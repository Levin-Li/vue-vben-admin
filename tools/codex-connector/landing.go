package main

import (
	_ "embed"
	"html/template"
	"net/http"
)

//go:embed landing.html
var landingHTML string
var landing = template.Must(template.New("landing").Parse(landingHTML))

// 仅在完成监听地址和来源 IP 检查后调用，不读取账号或客户端状态。
func serveLanding(w http.ResponseWriter, r *http.Request, host string) {
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
	h.Set("Referrer-Policy", "no-referrer")
	if r.Method == http.MethodHead {
		return
	}
	scheme := "http://"
	if r.TLS != nil {
		scheme = "https://"
	}
	_ = landing.Execute(w, struct {
		URL      string
		PlainLAN bool
	}{scheme + host + "/v1", r.TLS == nil && host != address})
}
