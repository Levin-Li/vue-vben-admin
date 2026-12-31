package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"os"
	"path/filepath"
	"runtime"
)

func (s *settingsStore) keyPath() string { return filepath.Join(filepath.Dir(s.path), "settings.key") }

func (s *settingsStore) prepareDir() error {
	if s.path == "" {
		return errSave
	}
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() {
		return errSave
	}
	return restrictDirectory(dir, info)
}

func privateFile(path string) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > 1024*1024 || runtime.GOOS != "windows" && info.Mode().Perm()&0077 != 0 {
		return nil, errRestore
	}
	return os.ReadFile(path)
}

func writeAndClose(f *os.File, data []byte) error {
	_, err := f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	return errors.Join(err, f.Close())
}

// 只在首次写入且不存在密文时生成密钥。禁止在密钥丢失或被替换时覆盖原数据。
func (s *settingsStore) localCipher(firstWrite bool) (cipher.AEAD, error) {
	key, err := privateFile(s.keyPath())
	if errors.Is(err, os.ErrNotExist) && firstWrite && !s.loaded {
		if _, e := os.Lstat(s.path); !errors.Is(e, os.ErrNotExist) {
			return nil, errSave
		}
		key = make([]byte, 32)
		rand.Read(key)
		f, e := os.OpenFile(s.keyPath(), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e != nil {
			return nil, e
		}
		if err = writeAndClose(f, key); err != nil {
			os.Remove(s.keyPath())
			return nil, err
		}
	}
	defer clear(key)
	if err != nil || len(key) != 32 {
		return nil, errRestore
	}
	digest := sha256.Sum256(key)
	if s.loaded && digest != s.keyDigest {
		return nil, errRestore
	}
	s.keyDigest = digest
	s.loaded = true
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}
