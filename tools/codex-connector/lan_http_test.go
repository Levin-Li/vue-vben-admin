package main

import (
	"crypto/tls"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLANProtocol(t *testing.T) {
	const host = "192.168.7.10:17653"
	for _, raw := range []string{"http://" + host, "https://" + host} {
		if got, _, err := parseLAN(raw, ""); err != nil || got != host {
			t.Errorf("valid %s", raw)
		}
	}
	for _, raw := range []string{"ftp://" + host, "http://8.8.8.8:17653", "http://0.0.0.0:17653", "http://127.0.0.1:17653", "http://" + host + "/v1", "http://user@" + host, "http://" + host + "?x=1", "http://192.168.7.10:80", "http://" + host + "#x"} {
		if _, _, err := parseLAN(raw, ""); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
	b := demo()
	key, _ := b.newKey("existing", false)
	b.lan = &http.Server{}
	b.lanAddr = host
	b.lanHTTP = true
	_, b.allow, _ = parseLAN("http://"+host, "192.168.7.5")
	check := func(ip, target, path, secret string, secure bool) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "http://"+target+path, nil)
		req.RemoteAddr = ip + ":12000"
		req.Header.Set("X-Forwarded-For", "192.168.7.5")
		if secure {
			req.TLS = &tls.ConnectionState{}
		}
		if secret != "" {
			req.Header.Set("Authorization", "Bearer "+secret)
		}
		w := httptest.NewRecorder()
		b.serve(w, req, host)
		return w
	}
	for _, ip := range []string{"192.168.7.6", "8.8.8.8", "127.0.0.1"} {
		if check(ip, host, "/v1/models", key, false).Code != 403 {
			t.Fatal("unauthorized peer")
		}
	}
	const peer = "192.168.7.5"
	if check(peer, host, "/v1/models", key, false).Code != 200 || check(peer, host, "/v1/models", "", false).Code != 401 || check(peer, "localhost:17653", "/v1", key, false).Code != 403 || check(peer, host, "/v1", key, true).Code != 403 {
		t.Fatal("LAN authentication or protocol mismatch")
	}
	if w := check(peer, host, "/v1", "", false); w.Code != 200 || !strings.Contains(w.Body.String(), "http://"+host+"/v1") || !strings.Contains(w.Body.String(), "明文") {
		t.Fatal("wrong Base URL")
	}
	b.lanHTTP = false
	if check(peer, host, "/v1/models", key, false).Code != 403 || check(peer, host, "/v1/models", key, true).Code != 200 {
		t.Fatal("HTTPS downgraded")
	}
}

func TestLANAddressSelection(t *testing.T) {
	const host = "192.168.1.8:17653"
	for _, raw := range []string{host, "https://" + host, "http://" + host + "/"} {
		if lanURL(raw, true) != "http://"+host || lanURL(raw, false) != "https://"+host {
			t.Fatal("protocol mismatch")
		}
	}
}

func TestLANPlainWebBoundary(t *testing.T) {
	b := demo()
	const host = "10.0.0.2:17653"
	b.lan = &http.Server{}
	b.lanAddr = host
	b.lanHTTP = true
	for _, tc := range []struct {
		path, origin string
		code         int
	}{
		{"/status", site, 200}, {"/status", "", 403}, {"/models", site, 403}, {"/chat", site, 403},
	} {
		body := "{}"
		if tc.path == "/chat" {
			body = `{"model":"fixture","effort":"low","messages":[{"role":"User","content":"hello"}]}`
		}
		r := httptest.NewRequest("POST", "http://"+host+tc.path, strings.NewReader(body))
		r.RemoteAddr = "10.0.0.3:17000"
		r.RequestURI = tc.path
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Levin-Page", page)
		if tc.origin != "" {
			r.Header.Set("Origin", tc.origin)
		}
		w := httptest.NewRecorder()
		b.serve(w, r, host)
		if w.Code != tc.code {
			t.Fatalf("web %s: %d", tc.path, w.Code)
		}
	}
}
