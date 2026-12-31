package main

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDiscovery(t *testing.T) {
	b := demo()
	key, _ := b.newKey("private-name", false)
	get := func(path, secret, origin, ip string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "http://"+address+path, nil)
		r.RemoteAddr = ip + ":1234"
		if secret != "" {
			r.Header.Set("Authorization", "Bearer "+secret)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		b.ServeHTTP(w, r)
		return w
	}
	const local = "127.0.0.1"
	for _, path := range []string{"/", "/v1", "/v1/"} {
		w := get(path+"?name=private-name", key, "", local)
		if w.Code != 200 || !strings.Contains(w.Body.String(), "http://"+address+"/v1") || w.Header().Get("Content-Security-Policy") == "" {
			t.Errorf("landing %s: %d", path, w.Code)
		}
		for _, s := range []string{key, "private-name", "fixture"} {
			if strings.Contains(w.Body.String(), s) {
				t.Fatal("leak")
			}
		}
		if get(path, "", "", "192.168.1.10").Code != 403 {
			t.Fatal("scope")
		}
	}
	const detail = "/v1/models/fixture"
	if get(detail, "", "", local).Code != 401 || get(detail, key, site, local).Code != 403 {
		t.Fatal("auth")
	}
	var list struct{ Data []json.RawMessage }
	if json.Unmarshal(get("/v1/models", key, "", local).Body.Bytes(), &list) != nil || len(list.Data) != 1 {
		t.Fatal("list")
	}
	w := get(detail, key, "", local)
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != string(list.Data[0]) {
		t.Fatal("detail")
	}
	for _, id := range []string{"missing", "fixture/extra", "fixture%2Fextra"} {
		w = get("/v1/models/"+id, key, "", local)
		if w.Code != 404 || !strings.Contains(w.Body.String(), "model_not_found") {
			t.Fatal("unknown")
		}
	}
}

func TestDesktopModels(t *testing.T) {
	b := demo()
	b.root = t.Context()
	if got := <-b.desktopModels(); got.code != "" || len(got.models) != 1 || got.models[0].ID != "fixture" {
		t.Fatal("desktop directory")
	}
	busy := demo()
	busy.root = t.Context()
	busy.setLimits(limits{1, 1, 0})
	j := busy.enqueue(t.Context(), "client")
	defer busy.finish(j)
	if got := <-busy.desktopModels(); got.code != "busy" {
		t.Fatal("desktop bypassed limit")
	}
}
