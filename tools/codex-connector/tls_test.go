package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Use a temporary certificate, trust pool and loopback transport; never touch
// the OS certificate store or open a LAN listener during automated tests.
func TestCertificateAndTransport(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("AppData", dir)
	t.Setenv("XDG_CONFIG_HOME", dir)
	if !strings.HasPrefix(certFolder(), dir) {
		t.Skip("temporary user directory unavailable")
	}
	if err := os.MkdirAll(certFolder(), 0700); err != nil {
		t.Fatal(err)
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	cert := &x509.Certificate{SerialNumber: big.NewInt(88), NotBefore: time.Now().Add(-time.Minute), NotAfter: time.Now().Add(time.Hour), IPAddresses: []net.IP{net.ParseIP("192.168.1.11")}, KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	der, err := x509.CreateCertificate(rand.Reader, cert, cert, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(certFolder(), "server.crt"), pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0600); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(filepath.Join(certFolder(), "server.key"), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: raw}), 0600); err != nil {
		t.Fatal(err)
	}
	b := demo()
	defer b.disableLAN()
	if err = b.configure("https://app.example.com", "https://192.168.1.12:17653", "", true); err == nil || b.lan != nil {
		t.Fatal("certificate name mismatch accepted")
	}
	const host = "192.168.1.11:17653"
	certPair, err := tls.LoadX509KeyPair(filepath.Join(certFolder(), "server.crt"), filepath.Join(certFolder(), "server.key"))
	if err != nil {
		t.Fatal(err)
	}
	b.lan = &http.Server{}
	b.lanAddr = host
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { r.RemoteAddr = "192.168.1.14:38723"; b.serve(w, r, host) }))
	server.TLS = &tls.Config{Certificates: []tls.Certificate{certPair}, MinVersion: tls.VersionTLS12}
	server.StartTLS()
	defer server.Close()
	pool := x509.NewCertPool()
	leaf, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	pool.AddCert(leaf)
	client := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, ServerName: "192.168.1.11", MinVersion: tls.VersionTLS12}}, Timeout: time.Second * 4}
	for _, tc := range []struct {
		origin, list string
		expected     int
	}{
		{"https://app.example.com", "", 204}, {"https://app.example.com", "192.168.1.14", 204}, {"https://app.example.com", "192.168.1.16", 403}, {"https://other.example.com", "", 403},
	} {
		_, allow, err := parseLAN("https://"+host, tc.list)
		if err != nil {
			t.Fatal(err)
		}
		b.mu.Lock()
		b.allow = allow
		b.mu.Unlock()
		endpoint, _ := url.JoinPath(server.URL, "status")
		req, _ := http.NewRequest("OPTIONS", endpoint, nil)
		req.Host = host
		req.Header.Set("Origin", tc.origin)
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != tc.expected {
			t.Fatalf("got %v for %+v", res.StatusCode, tc)
		}
	}
}
