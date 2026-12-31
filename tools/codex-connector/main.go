package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/signal"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

const address = "127.0.0.1:17653"

var pageID = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

func validSite(s string) bool {
	u, err := url.Parse(s)
	if err != nil || u.Hostname() == "" || u.User != nil || s != u.Scheme+"://"+u.Host || (u.Scheme != "http" && u.Scheme != "https") || strings.ContainsAny(u.Host, ",;") || strings.HasSuffix(u.Host, ":") {
		return false
	}
	if port := u.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return false
		}
	}
	return true
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}
type request struct {
	functions *functionContract
	calls     []toolCall
	usage     *tokenStats
	cap       int
	hints     string
	PagePlan  bool `json:"pagePlan,omitempty"`
	decision  event
	Model     string    `json:"model"`
	Effort    string    `json:"effort"`
	Messages  []message `json:"messages"`
}
type model struct {
	ID      string   `json:"id"`
	Label   string   `json:"label"`
	Default bool     `json:"isDefault"`
	Efforts []string `json:"efforts"`
	Effort  string   `json:"defaultEffort"`
}
type event map[string]any
type bridge struct {
	mu sync.Mutex
	sessions
	store    *settingsStore
	savedLAN networkSettings
	origin   string

	code       string
	peer       string
	decision   chan bool
	lan        *http.Server
	lanAddr    string
	lanHTTP    bool // 仅显式选择明文时为真，不能从 TLS 错误推导
	allow      map[netip.Addr]bool
	generation int
	root       context.Context

	run func(context.Context, *request, func(event) bool) ([]model, string)
}

func (b *bridge) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	b.serve(w, r, address)
}
func (b *bridge) serve(w http.ResponseWriter, r *http.Request, host string) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("Content-Type", "application/x-ndjson; charset=utf-8")
	h.Set("X-Content-Type-Options", "nosniff")
	fail := func(status int, code string) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(event{"error": code})
	}
	ip, err := netip.ParseAddrPort(r.RemoteAddr)
	b.mu.Lock()
	generation := b.generation
	allowed := err == nil && b.permitted(ip.Addr().Unmap(), host, r.TLS != nil)
	b.mu.Unlock()
	if !allowed || r.Host != host {
		fail(403, "origin")
		return
	}
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && (r.URL.Path == "/" || r.URL.Path == "/v1" || r.URL.Path == "/v1/") {
		serveLanding(w, r, host)
		return
	}
	if isAPI(r.URL.Path) {
		b.compatible(w, r, generation)
		return
	}
	origin := r.Header.Get("Origin")
	if len(r.Header.Values("Origin")) != 1 || !validSite(origin) || r.Header.Get("Cookie") != "" || r.Header.Get("Authorization") != "" {
		fail(403, "origin")
		return
	}
	h.Set("Access-Control-Allow-Origin", origin)
	h.Set("Vary", "Origin")
	switch r.RequestURI {
	case "/status", "/models", "/pair", "/disconnect", "/chat":
	default:
		fail(404, "request")
		return
	}
	if r.Method == "OPTIONS" {
		h.Set("Access-Control-Allow-Methods", "POST")
		h.Set("Access-Control-Allow-Headers", "Content-Type, X-Levin-Page")
		h.Set("Access-Control-Allow-Private-Network", "true")
		w.WriteHeader(204)
		return
	}
	key := r.Header.Get("X-Levin-Page")
	if r.Method != "POST" || r.Header.Get("Content-Type") != "application/json" || !pageID.MatchString(key) || len(r.Header.Values("X-Levin-Page")) != 1 {
		fail(400, "request")
		return
	}
	var data request
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 180000))
	dec.DisallowUnknownFields()
	if dec.Decode(&data) != nil || dec.Decode(new(any)) != io.EOF {
		fail(400, "request")
		return
	}
	var chat *request
	if r.URL.Path == "/chat" {
		if len(data.Messages) == 0 || len(data.Messages) > 80 || data.Model == "" || data.Effort == "" {
			fail(400, "request")
			return
		}
		for _, m := range data.Messages {
			if m.Role != "User" && m.Role != "Assistant" && m.Role != "System" {
				fail(400, "request")
				return
			}
		}
		chat = &data
	}
	b.mu.Lock()
	if generation != b.generation {
		b.mu.Unlock()
		fail(403, "origin")
		return
	}
	key = origin + "|" + host + "/" + ip.Addr().String() + "/" + key
	b.prune()
	_, paired := b.clients[key]
	if r.URL.Path == "/status" {
		b.mu.Unlock()
		_ = json.NewEncoder(w).Encode(event{"version": 1, "paired": paired, "pageTools": true})
		return
	}
	if r.URL.Path != "/pair" && !paired {
		b.mu.Unlock()
		fail(403, "pair")
		return
	}
	if r.URL.Path == "/disconnect" {
		b.remove(key)
		b.mu.Unlock()
		_ = json.NewEncoder(w).Encode(event{"done": true})
		return
	}
	pair := r.URL.Path == "/pair" && !paired
	if pair && (b.pairing != "" || b.full()) {
		reason := "busy"
		if b.full() {
			reason = "capacity"
		}
		b.mu.Unlock()
		fail(409, reason)
		return
	}
	j := b.enqueue(r.Context(), key)
	if j == nil {
		b.mu.Unlock()
		fail(429, "busy")
		return
	}
	if pair {
		b.pairing = key
	}
	b.mu.Unlock()
	defer b.finish(j)
	if !j.wait() {
		fail(503, "timeout")
		return
	}
	ctx, cancel := j.ctx, j.cancel
	emit := func(e event) bool {
		if json.NewEncoder(w).Encode(e) != nil || http.NewResponseController(w).Flush() != nil {
			cancel()
			return false
		}
		return true
	}
	if pair {
		n, err := rand.Int(rand.Reader, big.NewInt(900000))
		if err != nil {
			fail(500, "pair")
			return
		}
		code := fmt.Sprint(100000 + n.Int64())
		if !emit(event{"challenge": code}) {
			return
		}
		if !b.approve(ctx, code, ip.Addr().String(), origin) || ctx.Err() != nil {
			emit(event{"error": "pair"})
			return
		}
	}
	models, code := b.run(ctx, chat, emit)
	if ctx.Err() != nil {
		return
	}
	if code != "" {
		emit(event{"error": code})
		return
	}
	b.mu.Lock()
	if ctx.Err() != nil {
		b.mu.Unlock()
		return
	}
	entry := b.clients[key]
	if pair {
		b.serial++
		entry.label = fmt.Sprintf("网页 %d · %s · %s", b.serial, origin, ip.Addr())
		b.pairing = ""
	}
	entry.until = time.Now().Add(30 * time.Minute)
	b.clients[key] = entry
	b.mu.Unlock()
	if chat == nil {
		emit(event{"models": models})
	} else if chat.PagePlan {
		if chat.decision == nil {
			emit(event{"error": "protocol"})
			return
		}
		emit(event{"done": true, "decision": chat.decision})
	} else {
		emit(event{"done": true})
	}
}

func main() {
	runtime.LockOSThread()
	if len(os.Args) > 1 && os.Args[1] == "--check" {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		models, code := runCodex(ctx, nil, func(event) bool { return true })
		if code != "" {
			fmt.Println(code)
			os.Exit(1)
		}
		fmt.Printf("ChatGPT OK · %d models\n", len(models))
		return
	}
	if !installIfNeeded() {
		return
	}
	listener, err := net.Listen("tcp4", address)
	if err != nil {
		notify("连接助手可能已经在运行。请回到网页检查连接状态。")
		return
	}
	defer listener.Close()
	if findCodex() == "" {
		notify("这台电脑上没有找到 Codex。请先安装 Codex 并用 ChatGPT 登录。")
		return
	}
	root, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	handler := &bridge{run: runCodex, root: root}
	restoreErr := handler.restore(localStore())
	srv := &http.Server{Handler: handler, BaseContext: func(net.Listener) context.Context { return root }, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 125 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 8192}
	go func() { _ = srv.Serve(listener); stop() }()
	handler.runWindow(restoreErr)
	handler.disableLAN()
	stop()
	_ = srv.Close()
}
