package main

import (
	"bufio"
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

const site = "https://app.example.com"
const page = "abbb1111-abbb-4567-9876-bbbb00000000"

func demo() *bridge {
	return &bridge{run: func(ctx context.Context, req *request, emit func(event) bool) ([]model, string) {
		if req == nil {
			return []model{{ID: "fixture", Label: "Fixture", Efforts: []string{"low"}, Effort: "low", Default: true}}, ""
		}
		if req.Model != "fixture" {
			return nil, "models"
		}
		emit(event{"delta": "一"})
		emit(event{"delta": "二"})
		return nil, ""
	}}
}
func hit(b *bridge, path, body, key string) *httptest.ResponseRecorder {
	return hitFrom(b, path, body, key, site)
}
func hitFrom(b *bridge, path, body, key, origin string) *httptest.ResponseRecorder {
	method := "POST"
	if path == "/v1/models" {
		method = "GET"
	}
	r := httptest.NewRequest(method, "http://"+address+path, strings.NewReader(body))
	r.RequestURI = path
	r.RemoteAddr = "127.0.0.1:45678"
	r.Header.Set("Content-Type", "application/json")
	if strings.HasPrefix(path, "/v1/") {
		r.Header.Set("Authorization", "Bearer "+key)
	} else {
		r.Header.Set("Origin", origin)
		r.Header.Set("X-Levin-Page", key)
	}
	w := httptest.NewRecorder()
	b.ServeHTTP(w, r)
	return w
}
func TestPair(t *testing.T) {
	b := demo()
	if hit(b, "/models", "{}", page).Code != 403 {
		t.Fatal("unpaired")
	}
	b.decision = nil
	go func() {
		for {
			b.mu.Lock()
			d := b.decision
			b.mu.Unlock()
			if d != nil {
				d <- true
				return
			}
			time.Sleep(time.Millisecond)
		}
	}()
	if s := hit(b, "/pair", "{}", page).Body.String(); !strings.Contains(s, "challenge") || !strings.Contains(s, "fixture") {
		t.Fatal(s)
	}
	if hit(b, "/models", "{}", page).Code != 200 || hit(b, "/models", "{}", strings.Replace(page, "a", "c", 1)).Code != 403 {
		t.Fatal("isolation")
	}
	if !strings.Contains(hit(b, "/chat", `{"model":"fixture","effort":"low","messages":[{"role":"User","content":"test"}]}`, page).Body.String(), `"done":true`) {
		t.Fatal("stream")
	}
	hit(b, "/disconnect", "{}", page)
	if hit(b, "/models", "{}", page).Code != 403 {
		t.Fatal("disconnect")
	}
}
func TestLAN(t *testing.T) {
	b := demo()
	host := "192.168.1.9:17653"
	check := func(ip string, secure bool) bool { return b.permitted(netip.MustParseAddr(ip), host, secure) }
	if check("192.168.1.3", true) {
		t.Fatal("open by default")
	}
	if err := b.configure("https://"+host, "", true); err == nil || b.lan != nil {
		t.Fatal("no cert")
	}
	for _, ip := range []string{"0.0.0.0", "8.8.8.8", "localhost", "127.0.0.1", "172.32.0.1"} {
		if _, _, err := parseLAN("https://"+ip+":17653", ""); err == nil {
			t.Fatal(ip)
		}
	}
	if _, _, e := parseLAN("https://"+host, "192.168.1.5,"); e == nil {
		t.Fatal("invalid list")
	}
	b.lan = &http.Server{}
	b.lanAddr = host
	if !check("192.168.1.3", true) || check("8.8.8.8", true) || check("192.168.1.3", false) {
		t.Fatal("blank list")
	}
	_, b.allow, _ = parseLAN("https://"+host, "192.168.1.4，10.0.0.1")
	if check("192.168.1.3", true) || !check("192.168.1.4", true) {
		t.Fatal("list")
	}
	r := httptest.NewRequest("POST", "https://"+host+"/status", strings.NewReader("{}"))
	r.RemoteAddr = "192.168.1.3:59433"
	r.RequestURI = "/status"
	r.Header.Set("X-Forwarded-For", "192.168.1.4")
	r.TLS = &tls.ConnectionState{}
	w := httptest.NewRecorder()
	b.serve(w, r, host)
	if w.Code != 403 {
		t.Fatal("wrong peer")
	}
}
func TestCompatible(t *testing.T) {
	b := demo()
	if hit(b, "/v1/models", "", "").Code != 401 {
		t.Fatal("default off")
	}
	key, _ := b.newKey("demo", false)
	if hit(b, "/v1/models", "", key).Code != 200 {
		t.Fatal("models")
	}
	for _, tc := range []struct{ path, body, end string }{
		{"/v1/chat/completions", `"messages":[{"role":"user","content":"hi"}]`, "data: [DONE]"},
		{"/v1/responses", `"input":[{"role":"user","content":[{"type":"input_text","text":"hi"}]}]`, "event: response.completed"},
	} {
		body := `{"model":"fixture",` + tc.body
		plain := hit(b, tc.path, body+"}", key)
		if !json.Valid(plain.Body.Bytes()) || !strings.Contains(plain.Body.String(), "一二") {
			t.Fatal(plain.Body.String())
		}
		stream := hit(b, tc.path, body+`,"stream":true}`, key)
		if !strings.Contains(stream.Body.String(), tc.end) || !strings.HasPrefix(stream.Header().Get("Content-Type"), "text/event-stream") {
			t.Fatal(stream.Body.String())
		}
		if hit(b, tc.path, body+`,"tools":[{"type":"invalid"}]}`, key).Code != 400 {
			t.Fatal("unsupported tools")
		}
	}
	fresh, _ := b.newKey("demo", true)
	if hit(b, "/v1/models", "", key).Code != 401 {
		t.Fatal("rotation")
	}
	b.remove("api:demo")
	if hit(b, "/v1/models", "", fresh).Code != 401 {
		t.Fatal("revoke")
	}
}
func TestStreamCancellation(t *testing.T) {
	for _, path := range []string{"/v1/responses", "/v1/chat/completions"} {
		b := demo()
		original := b.run
		stop := make(chan struct{})
		b.run = func(ctx context.Context, r *request, emit func(event) bool) ([]model, string) {
			if r == nil {
				return original(ctx, r, emit)
			}
			emit(event{"delta": "first"})
			<-ctx.Done()
			close(stop)
			return nil, "stopped"
		}
		srv := httptest.NewServer(b)
		body := `{"model":"fixture","input":"test","stream":true}`
		if path != "/v1/responses" {
			body = `{"model":"fixture","messages":[{"role":"user","content":"test"}],"stream":true}`
		}
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		r, _ := http.NewRequestWithContext(ctx, "POST", srv.URL+path, strings.NewReader(body))
		r.Host = address
		key, _ := b.newKey("demo", false)
		r.Header.Set("Authorization", "Bearer "+key)
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			cancel()
			t.Fatal(err)
		}
		scanner := bufio.NewScanner(res.Body)
		seen := false
		for scanner.Scan() {
			if strings.Contains(scanner.Text(), "first") {
				seen = true
				break
			}
		}
		cancel()
		res.Body.Close()
		srv.Close()
		select {
		case <-stop:
		case <-time.After(time.Second):
			t.Fatal("not stopped")
		}
		if !seen || hit(b, "/v1/models", "", key).Code != 200 {
			t.Fatal("no delta or not reusable")
		}
	}
}
func TestOfficialClient(t *testing.T) {
	client := os.Getenv("LEVIN_SDK_TEST")
	if client == "" {
		t.Skip("set LEVIN_SDK_TEST to run the external SDK")
	}
	b := demo()
	if os.Getenv("LEVIN_LIVE_CODEX") == "yes" {
		b.run = runCodex
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { r.Host = address; b.ServeHTTP(w, r) }))
	defer srv.Close()
	cmd := exec.Command("node", client)
	key, _ := b.newKey("SDK", false)
	cmd.Stdin = strings.NewReader(srv.URL + "/v1\n" + key)
	cmd.Stdout = os.Stdout
	cmd.Stderr = io.Discard
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
}

func TestOriginPairing(t *testing.T) {
	b := demo()
	pairTest(t, b, page)
	for _, origin := range []string{"", "null", "*", "https://user@example.com", "https://example.com/path", "https://x,https://y"} {
		if hitFrom(b, "/status", "{}", page, origin).Code != 403 {
			t.Fatal(origin)
		}
	}
	const other = "http://another.example:8080"
	call := func(path string) *httptest.ResponseRecorder { return hitFrom(b, path, "{}", page, other) }
	if w := call("/status"); w.Header().Get("Access-Control-Allow-Origin") != other || !strings.Contains(w.Body.String(), `"paired":false`) {
		t.Fatal(w.Body.String())
	}
	for _, path := range []string{"/disconnect", "/models"} {
		if call(path).Code != 403 {
			t.Fatal(path)
		}
	}
	for _, accept := range []bool{false, true} {
		done := make(chan *httptest.ResponseRecorder, 1)
		go func() { done <- call("/pair") }()
		for deadline := time.Now().Add(time.Second); ; time.Sleep(time.Millisecond) {
			b.mu.Lock()
			answer, source, code := b.decision, b.origin, b.code
			b.mu.Unlock()
			if answer != nil {
				if source != other || len(code) != 6 {
					t.Fatal("prompt", source, code)
				}
				answer <- accept
				break
			}
			if time.Now().After(deadline) {
				t.Fatal("no prompt")
			}
		}
		w := <-done
		if strings.Contains(w.Body.String(), "models") != accept || (call("/models").Code == 200) != accept {
			t.Fatal(w.Body.String())
		}
	}
	call("/disconnect")
	if hit(b, "/models", "{}", page).Code != 200 || call("/models").Code != 403 {
		t.Fatal("cross-origin disconnect")
	}
}

func TestPageDecision(t *testing.T) {
	b := demo()
	const body = `{"model":"fixture","effort":"low","messages":[{"role":"User","content":"查询"}],"pagePlan":true}`
	if w := hit(b, "/chat", body, page); w.Code != 403 {
		t.Fatal("未配对页面不应调用")
	}
	pairTest(t, b, page)
	if !strings.Contains(hit(b, "/status", "{}", page).Body.String(), `"pageTools":true`) {
		t.Fatal("缺少能力声明")
	}
	b.run = func(ctx context.Context, r *request, emit func(event) bool) ([]model, string) {
		if r == nil || !r.PagePlan {
			t.Fatal("不是页面请求")
		}
		r.decision = parseDecision(`{"tool":"page_assist","args":"{}","text":""}`)
		return nil, ""
	}
	w := hit(b, "/chat", body, page)
	if !strings.Contains(w.Body.String(), `"decision"`) || strings.Contains(w.Body.String(), `"delta"`) {
		t.Fatal(w.Body.String())
	}
	if parseDecision(`{"tool":"shell","args":"{}","text":""}`) != nil || parseDecision("普通回复") != nil {
		t.Fatal("非法工具")
	}
}

func TestRealPagePlanner(t *testing.T) {
	if os.Getenv("LEVIN_LIVE_CODEX") != "yes" {
		t.Skip("仅本机显式实测")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	models, code := runCodex(ctx, nil, func(event) bool { return true })
	if code != "" || len(models) == 0 {
		t.Fatal("模型目录", code)
	}
	req := request{PagePlan: true, Model: models[0].ID, Effort: models[0].Efforts[0], Messages: []message{{Role: "User", Content: "只回复连接成功"}}}
	_, code = runCodex(ctx, &req, func(event) bool { t.Fatal("不能将页面决策作为普通文本输出"); return false })
	if code != "" || req.decision["tool"] != "final" {
		t.Fatal("页面协议", code)
	}
}
