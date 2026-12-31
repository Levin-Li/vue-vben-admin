package main

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

func testStore(t *testing.T) *settingsStore {
	t.Helper()
	return &settingsStore{path: filepath.Join(t.TempDir(), "settings.bin")}
}

func TestRestartSettings(t *testing.T) {
	store := testStore(t)
	start := func() *bridge {
		b := demo()
		if err := b.restore(&settingsStore{path: store.path}); err != nil {
			t.Fatal(err)
		}
		return b
	}
	b := start()
	b.clients["page"] = session{label: "website", until: time.Now().Add(time.Hour)}
	first, _ := b.newKey("one", false)
	second, _ := b.newKey("two", false)
	if first == "" || second == "" || !b.setLimits(limits{3, 1, 4}) {
		t.Fatal("initial setup")
	}
	if err := b.applyNetwork(networkSettings{false, "https://192.168.1.2:17653", "192.168.1.3"}); err != nil {
		t.Fatal(err)
	}
	b.clients["page"] = session{label: "website", until: time.Now().Add(time.Hour)}
	third, err := b.newKey("three", false)
	if err == nil || third != "" {
		t.Fatal("client limit")
	}
	b.remove("page")
	third, err = b.newKey("three", false)
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{store.path, store.keyPath()} {
		info, err := os.Lstat(path)
		if err != nil || !info.Mode().IsRegular() || runtime.GOOS != "windows" && info.Mode().Perm() != 0600 {
			t.Fatal("unsafe file")
		}
	}
	raw, _ := os.ReadFile(store.path)
	if len(raw) == 0 || bytes.Contains(raw, []byte(first)) || bytes.Contains(raw, []byte(second)) {
		t.Fatal("unprotected storage")
	}
	b = start()
	if b.limit != (limits{3, 1, 4}) || b.savedLAN.Enabled || b.savedLAN.IPs != "192.168.1.3" || b.lan != nil || len(b.clients) != 3 {
		t.Fatal("restore")
	}
	for _, k := range []string{first, second, third} {
		if hit(b, "/v1/models", "", k).Code != 200 {
			t.Fatal("lost key")
		}
	}
	replacement, err := b.newKey("one", true)
	if err != nil || b.disconnect("api:two") != nil {
		t.Fatal("edit")
	}
	b = start()
	for _, k := range []string{first, second} {
		if hit(b, "/v1/models", "", k).Code != 401 {
			t.Fatal("stale key")
		}
	}
	for _, k := range []string{replacement, third} {
		if hit(b, "/v1/models", "", k).Code != 200 {
			t.Fatal("unrelated key")
		}
	}
}

func TestStorageFailure(t *testing.T) {
	s := testStore(t)
	b := demo()
	if err := b.restore(s); err != nil {
		t.Fatal(err)
	}
	key, _ := b.newKey("one", false)
	moved := s.keyPath() + ".other"
	if err := os.Rename(s.keyPath(), moved); err != nil {
		t.Fatal(err)
	}
	if _, err := b.newKey("one", true); err == nil || b.disconnect("api:one") == nil || b.setLimits(limits{1, 1, 1}) || b.limit.clients != 10 || hit(b, "/v1/models", "", key).Code != 200 {
		t.Fatal("partial update")
	}
	if demo().restore(&settingsStore{path: s.path}) == nil {
		t.Fatal("missing key accepted")
	}
	if _, err := os.Lstat(s.keyPath()); !os.IsNotExist(err) {
		t.Fatal("missing key regenerated")
	}
	if err := os.Rename(moved, s.keyPath()); err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(s.path)
	raw[len(raw)-1] ^= 1
	if err := os.WriteFile(s.path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	b = demo()
	if b.restore(s) == nil || b.lan != nil || len(b.clients) > 0 {
		t.Fatal("corrupt data")
	}
	if _, err := b.newKey("two", false); err == nil {
		t.Fatal("overwrite")
	}
}

func TestRestoreUnavailableNetwork(t *testing.T) {
	s := testStore(t)
	b := demo()
	if err := b.restore(s); err != nil {
		t.Fatal(err)
	}
	// 模拟配置中保存的证书暂不可用，不实际开启外部端口。
	t.Setenv("HOME", t.TempDir())
	t.Setenv("AppData", t.TempDir())
	b.savedLAN = networkSettings{true, "https://192.168.1.99:17653", "192.168.1.2"}
	b.clients["page"] = session{label: "website", until: time.Now().Add(time.Hour)}
	key, err := b.newKey("retained", false)
	if err != nil {
		t.Fatal(err)
	}
	restored := demo()
	if restored.restore(s) == nil || restored.lan != nil || restored.savedLAN != b.savedLAN || len(restored.clients) != 1 || hit(restored, "/v1/models", "", key).Code != 200 {
		t.Fatal("unsafe fallback or lost authorization")
	}
	if err := restored.applyNetwork(networkSettings{}); err != nil {
		t.Fatal(err)
	}
	disabled := demo()
	if disabled.restore(s) != nil || disabled.savedLAN.Enabled || hit(disabled, "/v1/models", "", key).Code != 200 {
		t.Fatal("disable not persisted")
	}
}
