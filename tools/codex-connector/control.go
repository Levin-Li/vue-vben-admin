package main

import (
	"context"

	"crypto/tls"

	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

func (b *bridge) approve(ctx context.Context, code, peer, origin string) bool {
	b.mu.Lock()
	if ctx.Err() != nil {
		b.mu.Unlock()
		return false
	}
	answer := make(chan bool, 1)
	b.code, b.peer, b.origin, b.decision = code, peer, origin, answer
	b.mu.Unlock()
	defer func() {
		b.mu.Lock()
		b.code = ""
		b.peer = ""
		b.origin = ""
		b.decision = nil
		b.mu.Unlock()
	}()
	select {
	case <-ctx.Done():
		return false
	case <-time.After(85 * time.Second):
		return false
	case ok := <-answer:
		return ok
	}
}
func private(ip netip.Addr) bool { return ip.Is4() && ip.IsPrivate() }
func (b *bridge) permitted(ip netip.Addr, host string, encrypted bool) bool {
	if host == address {
		return ip.IsLoopback()
	}
	return encrypted == !b.lanHTTP && b.lanAddr == host && b.lan != nil && private(ip) && (len(b.allow) == 0 || b.allow[ip])
}

func parseLAN(raw, list string) (string, map[netip.Addr]bool, error) {
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Port() != "17653" || raw != u.Scheme+"://"+u.Host {
		return "", nil, fmt.Errorf("请使用 HTTP 或 HTTPS 私网地址，端口为 17653")
	}
	ip, err := netip.ParseAddr(u.Hostname())
	if err != nil || !private(ip) {
		return "", nil, fmt.Errorf("请填写这台电脑的局域网 IPv4 地址")
	}
	allow := map[netip.Addr]bool{}
	if strings.TrimSpace(list) != "" {
		for _, s := range strings.Split(strings.ReplaceAll(list, "，", ","), ",") {
			a, e := netip.ParseAddr(strings.TrimSpace(s))
			if e != nil || !private(a) {
				return "", nil, fmt.Errorf("名单只能填写局域网 IP，用逗号分隔")
			}
			allow[a] = true
		}
	}
	return u.Host, allow, nil
}
func certFolder() string {
	dir, e := os.UserConfigDir()
	if e != nil {
		return ""
	}
	return filepath.Join(dir, "LevinConnector")
}
func (b *bridge) disableLAN() {
	b.mu.Lock()
	old := b.lan
	b.lan = nil
	b.lanAddr = ""
	b.lanHTTP = false
	b.allow = nil
	b.invalidate()
	b.mu.Unlock()
	if old != nil {
		old.Close()
	}
}
func (b *bridge) configure(raw, ips string, enabled bool) error {
	return b.startNetwork(networkSettings{enabled, raw, ips}, false)
}
func (b *bridge) startNetwork(n networkSettings, persist bool) error {
	b.disableLAN()
	commit := func() error {
		if !persist {
			return nil
		}
		b.mu.Lock()
		defer b.mu.Unlock()
		if err := b.saveLocked(n, b.limit, "", ""); err != nil {
			return err
		}
		b.savedLAN = n
		return nil
	}
	if !n.Enabled {
		return commit()
	}
	raw, ips := n.Address, n.IPs
	host, allow, e := parseLAN(raw, ips)
	if e != nil {
		return e
	}
	plain := strings.HasPrefix(raw, "http://")
	var tlsConfig *tls.Config
	if !plain {
		dir := certFolder()
		if dir == "" {
			return fmt.Errorf("无法打开证书目录")
		}
		pair, e := serverPair(dir, strings.Split(host, ":")[0], time.Now())
		if e != nil {
			return e
		}
		tlsConfig = &tls.Config{Certificates: []tls.Certificate{pair}, MinVersion: tls.VersionTLS12}
	}
	ln, e := net.Listen("tcp4", host)
	if e != nil {
		return fmt.Errorf("无法监听此地址，请确认是本机 IP 且端口可用")
	}
	if err := commit(); err != nil {
		ln.Close()
		return err
	}
	srv := &http.Server{ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 125 * time.Second, IdleTimeout: 15 * time.Second, MaxHeaderBytes: 8192, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { b.serve(w, r, host) }), TLSConfig: tlsConfig}
	b.mu.Lock()
	b.lan = srv
	b.lanAddr = host
	b.lanHTTP = plain
	b.allow = allow
	b.mu.Unlock()
	go func() {
		var err error
		if plain {
			err = srv.Serve(ln)
		} else {
			err = srv.ServeTLS(ln, "", "")
		}
		if err != http.ErrServerClosed {
			b.mu.Lock()
			if b.lan == srv {
				b.lan = nil
				b.lanAddr = ""
				b.lanHTTP = false
				b.invalidate()
			}
			b.mu.Unlock()
		}
	}()
	return nil
}
func suggestion() string {
	addrs, _ := net.InterfaceAddrs()
	var ips []string
	for _, a := range addrs {
		if p, e := netip.ParsePrefix(a.String()); e == nil && private(p.Addr()) {
			ips = append(ips, p.Addr().String())
		}
	}
	slices.Sort(ips)
	if len(ips) > 0 {
		return "https://" + ips[0] + ":17653"
	}
	return ""
}

const (
	save = 1 + iota
	grant
	refuse
	copyAddress
	createKey
	copyKey
	revoke
	copyAPI
	folder
	quit
	resetKey
	dropPage
	applyLimits
	manageCertificates
	issueCertificate
	exportRoot
	exportServer
	copyPassword
	importServer
	backToSettings
)
