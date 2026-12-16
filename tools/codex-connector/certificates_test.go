package main

import (
	"crypto/tls"
	"crypto/x509"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestIssueForOtherDevice(t *testing.T) {
	dir := t.TempDir()
	now := time.Now().UTC().Truncate(time.Second)
	first, err := issueIP(dir, "192.168.92.47", 825, now, false)
	if err != nil {
		t.Fatal(err)
	}
	if first.leaf.NotAfter.Sub(first.leaf.NotBefore) != 825*24*time.Hour {
		t.Fatal("wrong lifetime")
	}
	if first.leaf.VerifyHostname("192.168.92.48") == nil {
		t.Fatal("incorrect IP accepted")
	}
	second, err := issueIP(dir, "10.55.2.9", 1, now, false)
	if err != nil || !first.root.Equal(second.root) {
		t.Fatal("root not reused", err)
	}
	if _, err = issueIP(dir, "10.55.2.9", 7, now, false); err == nil {
		t.Fatal("overwrote an existing identity")
	}
	renewed, err := issueIP(dir, "10.55.2.9", 7, now, true)
	if err != nil || !first.root.Equal(renewed.root) || second.leaf.Equal(renewed.leaf) {
		t.Fatal("renewal", err)
	}
	loaded, err := loadIdentity(dir, "192.168.92.47")
	if err != nil || !loaded.leaf.Equal(first.leaf) {
		t.Fatal("other identity changed", err)
	}
	if _, err = loadIdentity(dir, "172.16.1.3"); err == nil {
		t.Fatal("unexpected identity")
	}
	if _, err = os.Stat(filepath.Join(dir, "server.key")); !os.IsNotExist(err) {
		t.Fatal("legacy path overwritten")
	}
}
func TestIPInputAndDamagedRoot(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	for _, ip := range []string{"", "8.8.8.8", "127.0.0.1", "172.32.1.1", "10.0.0.256", "192.168.1.1:17653", "https://192.168.1.1", "../1", "0.0.0.0"} {
		if _, err := issueIP(dir, ip, 10, now, false); err == nil {
			t.Fatal(ip)
		}
	}
	for _, days := range []int{-1, 0, 826, 9999999} {
		if _, err := issueIP(dir, "10.0.0.1", days, now, false); err == nil {
			t.Fatal(days)
		}
	}
	if entries, _ := os.ReadDir(dir); len(entries) > 0 {
		t.Fatal("invalid request wrote files")
	}
	_, err := issueIP(dir, "10.0.0.2", 10, now, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = issueIP(dir, "10.0.0.3", 365, now.AddDate(10, 0, 0), false); err == nil {
		t.Fatal("expired issuer")
	}
	if err = os.Remove(filepath.Join(dir, ".issuer", "ca.key")); err != nil {
		t.Fatal(err)
	}
	if _, err = issueIP(dir, "10.0.0.3", 365, now, false); err == nil {
		t.Fatal("replaced missing issuer key")
	}
}
func TestPortableIdentity(t *testing.T) {
	source, dest := t.TempDir(), t.TempDir()
	ip := "172.16.32.88"
	now := time.Now()
	cert, err := issueIP(source, ip, 30, now, false)
	if err != nil {
		t.Fatal(err)
	}
	out, pass, err := exportIdentity(source, ip, true)
	if err != nil {
		t.Fatal(err)
	}
	contents, err := os.ReadFile(filepath.Join(out, "server.p12"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = importIdentity(dest, ip, contents, "wrong", now, false); err == nil {
		t.Fatal("wrong password accepted")
	}
	if _, err = importIdentity(dest, "172.16.32.89", contents, pass, now, false); err == nil {
		t.Fatal("wrong IP accepted")
	}
	if _, err = importIdentity(dest, ip, contents, pass, now.AddDate(0, 0, 31), false); err == nil {
		t.Fatal("expired leaf accepted")
	}
	moved, err := importIdentity(dest, ip, contents, pass, now, false)
	if err != nil {
		t.Fatal(err)
	}
	if !moved.root.Equal(cert.root) || !moved.leaf.Equal(cert.leaf) {
		t.Fatal("identity changed")
	}
	if _, err = os.Stat(filepath.Join(dest, ".issuer")); !os.IsNotExist(err) {
		t.Fatal("issuer private identity copied")
	}
	for _, name := range []string{"ca.key", "server.key"} {
		if _, err = os.Stat(filepath.Join(out, name)); !os.IsNotExist(err) {
			t.Fatal("plaintext key exported")
		}
	}
	rootOnly, _, err := exportIdentity(dest, ip, false)
	if err != nil {
		t.Fatal(err)
	}
	files, _ := os.ReadDir(rootOnly)
	if len(files) != 1 || files[0].Name() != "root.crt" {
		t.Fatal("root export contains unexpected files")
	}
	trust := x509.NewCertPool()
	pemData, err := os.ReadFile(filepath.Join(rootOnly, "root.crt"))
	if err != nil || !trust.AppendCertsFromPEM(pemData) {
		t.Fatal("root export", err)
	}
	pair, err := serverPair(dest, ip, now)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	server.TLS = &tls.Config{Certificates: []tls.Certificate{pair}, MinVersion: tls.VersionTLS12}
	server.StartTLS()
	defer server.Close()
	transport := &http.Transport{TLSClientConfig: &tls.Config{RootCAs: trust, ServerName: ip, MinVersion: tls.VersionTLS12}}
	client := http.Client{Transport: transport, Timeout: 5 * time.Second}
	res, err := client.Get(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	transport.CloseIdleConnections()
	if res.StatusCode != 204 {
		t.Fatal("TLS handshake failed")
	}
}
