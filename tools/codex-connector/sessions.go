package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"slices"
	"strings"
	"time"
)

type limits struct{ clients, parallel, queue int }
type session struct {
	label, secret string
	until         time.Time
}
type job struct {
	owner    string
	ctx      context.Context
	cancel   context.CancelFunc
	admitted chan struct{}
}
type sessions struct {
	clients map[string]session
	running map[*job]bool
	queue   []*job
	limit   limits
	serial  int
	pairing string
}

func (b *bridge) initLocked() {
	if b.clients != nil {
		return
	}
	b.clients = make(map[string]session)
	b.running = make(map[*job]bool)
	b.limit = limits{10, 2, 8}
}
func (b *bridge) prune() {
	b.initLocked()
	for key, s := range b.clients {
		if s.secret == "" && time.Now().After(s.until) {
			b.remove(key)
		}
	}
}
func (b *bridge) full() bool {
	reserved := 0
	if b.pairing != "" {
		reserved = 1
	}
	return len(b.clients)+reserved >= b.limit.clients
}
func (b *bridge) remove(id string) {
	delete(b.clients, id)
	for j := range b.running {
		if j.owner == id {
			j.cancel()
		}
	}
	for _, j := range b.queue {
		if j.owner == id {
			j.cancel()
		}
	}
}
func (b *bridge) invalidate() {
	b.initLocked()
	b.generation++
	for id, c := range b.clients {
		if c.secret == "" {
			delete(b.clients, id)
		}
	}
	for j := range b.running {
		j.cancel()
	}
	for _, j := range b.queue {
		j.cancel()
	}
}
func validLimits(l limits) bool {
	return l.clients >= 1 && l.clients <= 1000 && l.parallel >= 1 && l.parallel <= 32 && l.queue >= 0 && l.queue <= 1000
}
func (b *bridge) setLimits(l limits) bool {
	if !validLimits(l) {
		return false
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.initLocked()
	if b.saveLocked(b.savedLAN, l, "", "") != nil {
		return false
	}
	b.limit = l
	b.dispatch()
	return true
}
func (b *bridge) dispatch() {
	for len(b.running) < b.limit.parallel && len(b.queue) > 0 {
		j := b.queue[0]
		b.queue = b.queue[1:]
		if j.ctx.Err() != nil {
			continue
		}
		b.running[j] = true
		close(j.admitted)
	}
}

// Called while locked, in the same critical section as the authorization check.
func (b *bridge) enqueue(parent context.Context, owner string) *job {
	b.initLocked()
	if len(b.running) >= b.limit.parallel && len(b.queue) >= b.limit.queue {
		return nil
	}
	ctx, cancel := context.WithTimeout(parent, 115*time.Second)
	j := &job{owner, ctx, cancel, make(chan struct{})}
	b.queue = append(b.queue, j)
	b.dispatch()
	return j
}
func (j *job) wait() bool {
	select {
	case <-j.ctx.Done():
		return false
	case <-j.admitted:
		return j.ctx.Err() == nil
	}
}
func (b *bridge) finish(j *job) {
	j.cancel()
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.pairing == j.owner {
		b.pairing = ""
	}
	delete(b.running, j)
	if i := slices.Index(b.queue, j); i >= 0 {
		b.queue = slices.Delete(b.queue, i, i+1)
	}
	b.dispatch()
}
func validName(name string) bool {
	return name != "" && name == strings.TrimSpace(name) && len([]rune(name)) <= 24 && !strings.ContainsAny(name, "\r\n\t\x00")
}
func (b *bridge) newKey(name string, replace bool) (string, error) {
	name = strings.TrimSpace(name)
	if !validName(name) {
		return "", fmt.Errorf("请输入 1 到 24 个字的客户端名称")
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.prune()
	id := "api:" + name
	_, exists := b.clients[id]
	if exists != replace {
		return "", fmt.Errorf("客户端名称已使用或记录已失效")
	}
	if !exists && b.full() {
		return "", fmt.Errorf("已达客户端上限，请先停用不再使用的客户端")
	}
	var data [32]byte
	rand.Read(data[:])
	key := "lv-" + base64.RawURLEncoding.EncodeToString(data[:])
	if err := b.saveLocked(b.savedLAN, b.limit, name, key); err != nil {
		return "", err
	}
	if exists {
		b.remove(id)
	}
	b.clients[id] = session{label: name, secret: key}
	return key, nil
}
func (b *bridge) apiIdentity(header string) string {
	var found string
	for id, s := range b.clients {
		if s.secret != "" && subtle.ConstantTimeCompare([]byte(header), []byte("Bearer "+s.secret)) == 1 {
			found = id
		}
	}
	return found
}
