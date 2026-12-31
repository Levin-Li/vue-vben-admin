package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

type networkSettings struct {
	Enabled      bool
	Address, IPs string
}

// 只序列化显式字段。网页授权、等待中的申请和运行任务不可恢复。
type snapshot struct {
	Version                  int
	Network                  networkSettings
	Clients, Parallel, Queue int
	Keys                     map[string]string
}
type settingsStore struct {
	path      string
	keyDigest [32]byte
	loaded    bool
	blocked   bool
}

var errSave = errors.New("无法保存设置，修改未保存。请检查保存目录权限、密钥文件和磁盘空间。")
var errRestore = errors.New("安全设置读取失败，仅本机运行。请检查密钥文件和配置文件后重启，原文件已保留。")

func localStore() *settingsStore {
	s := &settingsStore{}
	if dir := certFolder(); dir != "" {
		s.path = filepath.Join(dir, "settings", "settings.bin")
	}
	return s
}

func (s *settingsStore) write(data snapshot) error {
	if s.blocked || s.path == "" {
		return errSave
	}
	plain, err := json.Marshal(data)
	if err != nil {
		return errSave
	}
	defer clear(plain)
	if s.prepareDir() != nil {
		return errSave
	}
	aead, err := s.localCipher(true)
	if err != nil {
		return errSave
	}
	encrypted := aead.Seal(nil, nil, plain, nil)
	dir := filepath.Dir(s.path)
	f, err := os.CreateTemp(dir, ".settings-*")
	if err != nil {
		return errSave
	}
	defer os.Remove(f.Name())
	if writeAndClose(f, encrypted) != nil {
		return errSave
	}
	if os.Rename(f.Name(), s.path) != nil {
		return errSave
	}
	return nil
}

// 在互斥锁内构造下一版快照，写入成功后才替换内存中的授权。
func (b *bridge) saveLocked(network networkSettings, l limits, editName, secret string) error {
	if b.store == nil {
		return nil
	}
	keys := map[string]string{}
	for _, client := range b.clients {
		if client.secret != "" && client.label != editName {
			keys[client.label] = client.secret
		}
	}
	if secret != "" {
		keys[editName] = secret
	}
	return b.store.write(snapshot{1, network, l.clients, l.parallel, l.queue, keys})
}

func (s *settingsStore) read() (snapshot, error) {
	var data snapshot
	if s.path == "" {
		return data, errRestore
	}
	if s.prepareDir() != nil {
		return data, errRestore
	}
	raw, err := privateFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return snapshot{Version: 1, Clients: 10, Parallel: 2, Queue: 8}, nil
	}
	if err != nil || len(raw) == 0 {
		return data, errRestore
	}
	aead, err := s.localCipher(false)
	if err != nil {
		return data, errRestore
	}
	plain, err := aead.Open(nil, nil, raw, nil)
	if err != nil {
		return data, errRestore
	}
	defer clear(plain)
	if json.Unmarshal(plain, &data) != nil || data.Version != 1 || !validLimits(limits{data.Clients, data.Parallel, data.Queue}) || len(data.Keys) > 1000 {
		return data, errRestore
	}
	for name, key := range data.Keys {
		raw, err := base64.RawURLEncoding.DecodeString(strings.TrimPrefix(key, "lv-"))
		if !validName(name) || !strings.HasPrefix(key, "lv-") || err != nil || len(raw) != 32 {
			return data, errRestore
		}
	}
	return data, nil
}

// 在启动回环服务之前恢复。网络错误不影响已解密的本机授权。
func (b *bridge) restore(s *settingsStore) error {
	b.initLocked()
	b.store = s
	data, err := s.read()
	if err != nil {
		s.blocked = true
		return errRestore
	}
	b.limit = limits{data.Clients, data.Parallel, data.Queue}
	for name, key := range data.Keys {
		b.clients["api:"+name] = session{label: name, secret: key}
	}
	b.savedLAN = data.Network
	if data.Network.Enabled {
		return b.configure(data.Network.Address, data.Network.IPs, true)
	}
	return nil
}

func (b *bridge) applyNetwork(n networkSettings) error {
	return b.startNetwork(n, true)
}

func (b *bridge) disconnect(id string) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if client := b.clients[id]; client.secret != "" {
		if err := b.saveLocked(b.savedLAN, b.limit, client.label, ""); err != nil {
			return err
		}
	}
	b.remove(id)
	return nil
}
