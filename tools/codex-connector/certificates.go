package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"time"

	"software.sslmate.com/src/go-pkcs12"
)

const maxDays = 825

type identity struct {
	leaf, root *x509.Certificate
	key        *ecdsa.PrivateKey
}

func certificateIP(input string) (string, error) {
	a, err := netip.ParseAddr(strings.TrimSpace(input))
	if err != nil || !private(a) {
		return "", errors.New("请输入局域网 IPv4 地址，例如 192.168.1.20，不要带端口。")
	}
	return a.String(), nil
}
func certPEM(c *x509.Certificate) []byte {
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: c.Raw})
}
func keyPEM(k *ecdsa.PrivateKey) ([]byte, error) {
	der, e := x509.MarshalPKCS8PrivateKey(k)
	if e != nil {
		return nil, e
	}
	return pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}), nil
}
func serial() *big.Int {
	var b [16]byte
	rand.Read(b[:])
	b[0] |= 1
	return new(big.Int).SetBytes(b[:])
}
func fingerprint(c *x509.Certificate) string {
	return fmt.Sprintf("%X", sha256.Sum256(c.Raw))
}
func secureDir(path string) error {
	if path == "" || !filepath.IsAbs(path) {
		return errors.New("证书目录不可用")
	}
	if err := os.MkdirAll(path, 0700); err != nil {
		return err
	}
	info, e := os.Lstat(path)
	if e != nil || !info.IsDir() {
		return errors.New("请使用独立的本机证书目录")
	}
	return nil
}
func saveFiles(parent, prefix string, files map[string][]byte) (string, error) {
	if err := secureDir(parent); err != nil {
		return "", err
	}
	dir, err := os.MkdirTemp(parent, prefix)
	if err != nil {
		return "", err
	}
	for name, data := range files {
		if e := os.WriteFile(filepath.Join(dir, name), data, 0600); e != nil {
			os.RemoveAll(dir)
			return "", e
		}
	}
	return dir, nil
}

// Only the issuing computer has this private key. Never put it in a transfer bundle.
func issuer(dir string, now time.Time) (*x509.Certificate, *ecdsa.PrivateKey, error) {
	if e := secureDir(dir); e != nil {
		return nil, nil, e
	}
	path := filepath.Join(dir, ".issuer")
	info, e := os.Lstat(path)
	if errors.Is(e, os.ErrNotExist) {
		k, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			return nil, nil, err
		}
		id := serial()
		t := &x509.Certificate{SerialNumber: id, Subject: pkix.Name{CommonName: "Levin Connector Local CA " + id.Text(16)[:8]}, NotBefore: now, NotAfter: now.AddDate(10, 0, 0),
			BasicConstraintsValid: true, IsCA: true, MaxPathLenZero: true, KeyUsage: x509.KeyUsageCertSign, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
		der, err := x509.CreateCertificate(rand.Reader, t, t, &k.PublicKey, k)
		if err != nil {
			return nil, nil, err
		}
		key, err := keyPEM(k)
		if err != nil {
			return nil, nil, err
		}
		temp, err := saveFiles(dir, ".new-issuer-", map[string][]byte{"ca.key": key, "root.crt": pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})})
		if err != nil {
			return nil, nil, err
		}
		if err = os.Rename(temp, path); err != nil {
			os.RemoveAll(temp)
			return nil, nil, err
		}
	} else if e != nil || !info.IsDir() {
		return nil, nil, errors.New("本机根证书目录异常，请联系管理员")
	}
	pair, err := tls.LoadX509KeyPair(filepath.Join(path, "root.crt"), filepath.Join(path, "ca.key"))
	if err != nil {
		return nil, nil, errors.New("根证书或签发密钥缺失或损坏，请恢复原文件，不会自动覆盖")
	}
	ca, err := x509.ParseCertificate(pair.Certificate[0])
	key, ok := pair.PrivateKey.(*ecdsa.PrivateKey)
	if err != nil || !ok || !ca.IsCA || ca.CheckSignatureFrom(ca) != nil || now.Before(ca.NotBefore) || !now.Before(ca.NotAfter) {
		return nil, nil, errors.New("根证书已失效，请联系管理员")
	}
	return ca, key, nil
}

func issueIP(dir, raw string, days int, now time.Time, replace bool) (identity, error) {
	ip, e := certificateIP(raw)
	if e != nil {
		return identity{}, e
	}
	if days < 1 || days > maxDays {
		return identity{}, fmt.Errorf("有效期请填写 1 到 %d 天", maxDays)
	}
	now = now.UTC().Truncate(time.Second)
	ca, signer, e := issuer(dir, now)
	if e != nil {
		return identity{}, e
	}
	until := now.AddDate(0, 0, days)
	if until.After(ca.NotAfter) {
		return identity{}, fmt.Errorf("根证书到 %s 到期，请选择更短的期限或联系管理员", ca.NotAfter.Local().Format("2006-01-02"))
	}
	k, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if e != nil {
		return identity{}, e
	}
	t := &x509.Certificate{SerialNumber: serial(), Subject: pkix.Name{CommonName: ip}, NotBefore: now, NotAfter: until,
		IPAddresses: []net.IP{net.ParseIP(ip)}, BasicConstraintsValid: true,
		KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	der, e := x509.CreateCertificate(rand.Reader, t, ca, &k.PublicKey, signer)
	if e != nil {
		return identity{}, e
	}
	leaf, e := x509.ParseCertificate(der)
	if e != nil {
		return identity{}, e
	}
	return storeIdentity(dir, ip, identity{leaf, ca, k}, now, replace)
}

func (c identity) verify(ip string, now time.Time) error {
	if c.leaf == nil || c.root == nil || c.key == nil || c.leaf.IsCA || !c.root.IsCA || !c.key.PublicKey.Equal(c.leaf.PublicKey) || c.root.CheckSignatureFrom(c.root) != nil || len(c.leaf.IPAddresses) != 1 || len(c.leaf.DNSNames) > 0 || c.leaf.VerifyHostname(ip) != nil {
		return errors.New("证书、IP 或服务器私钥不匹配")
	}
	roots := x509.NewCertPool()
	roots.AddCert(c.root)
	_, err := c.leaf.Verify(x509.VerifyOptions{Roots: roots, CurrentTime: now, DNSName: ip, KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}})
	if err != nil {
		return errors.New("证书过期、尚未生效或签发信息不匹配")
	}
	return nil
}
func identityDir(dir, ip string) string { return filepath.Join(dir, "identities", ip) }
func hasIdentity(dir, ip string) bool {
	_, e := os.Lstat(filepath.Join(identityDir(dir, ip), "current"))
	return !errors.Is(e, os.ErrNotExist)
}
func storeIdentity(dir, ip string, c identity, now time.Time, replace bool) (identity, error) {
	if err := c.verify(ip, now); err != nil {
		return identity{}, err
	}
	if err := secureDir(dir); err != nil {
		return identity{}, err
	}
	if !replace && hasIdentity(dir, ip) {
		return identity{}, errors.New("该地址已有证书，请确认后再更换")
	}
	if err := secureDir(filepath.Join(dir, "identities")); err != nil {
		return identity{}, err
	}
	dest := identityDir(dir, ip)
	raw, e := keyPEM(c.key)
	if e != nil {
		return identity{}, e
	}
	v, e := saveFiles(dest, "cert-", map[string][]byte{"server.crt": certPEM(c.leaf), "server.key": raw, "root.crt": certPEM(c.root)})
	if e != nil {
		return identity{}, e
	}
	// Publish only a complete pair, leaving the previous version intact.
	pointer, e := os.CreateTemp(dest, ".active-")
	if e != nil {
		return identity{}, e
	}
	defer os.Remove(pointer.Name())
	_, e = pointer.WriteString(filepath.Base(v))
	closeErr := pointer.Close()
	if e != nil || closeErr != nil {
		return identity{}, errors.New("证书未能保存，请检查磁盘空间")
	}
	if e = os.Rename(pointer.Name(), filepath.Join(dest, "current")); e != nil {
		return identity{}, e
	}
	return c, nil
}
func loadIdentity(dir, raw string) (identity, error) {
	ip, e := certificateIP(raw)
	if e != nil {
		return identity{}, e
	}
	base := identityDir(dir, ip)
	current, e := os.ReadFile(filepath.Join(base, "current"))
	if e != nil {
		return identity{}, errors.New("请先为这个 IP 生成或导入证书")
	}
	if !bytes.HasPrefix(current, []byte("cert-")) || !filepath.IsLocal(string(current)) || filepath.Base(string(current)) != string(current) {
		return identity{}, errors.New("证书索引无效")
	}
	version := filepath.Join(base, string(current))
	pair, e := tls.LoadX509KeyPair(filepath.Join(version, "server.crt"), filepath.Join(version, "server.key"))
	if e != nil {
		return identity{}, errors.New("证书或私钥损坏")
	}
	leaf, e := x509.ParseCertificate(pair.Certificate[0])
	if e != nil {
		return identity{}, e
	}
	key, ok := pair.PrivateKey.(*ecdsa.PrivateKey)
	data, e := os.ReadFile(filepath.Join(version, "root.crt"))
	block, _ := pem.Decode(data)
	if e != nil || block == nil || !ok {
		return identity{}, errors.New("证书格式无效")
	}
	ca, e := x509.ParseCertificate(block.Bytes)
	if e != nil {
		return identity{}, e
	}
	return identity{leaf, ca, key}, nil
}
func serverPair(dir, ip string, now time.Time) (tls.Certificate, error) {
	if hasIdentity(dir, ip) {
		c, e := loadIdentity(dir, ip)
		if e != nil {
			return tls.Certificate{}, e
		}
		if e = c.verify(ip, now); e != nil {
			return tls.Certificate{}, e
		}
		return tls.Certificate{Certificate: [][]byte{c.leaf.Raw}, Leaf: c.leaf, PrivateKey: c.key}, nil
	}
	pair, e := tls.LoadX509KeyPair(filepath.Join(dir, "server.crt"), filepath.Join(dir, "server.key"))
	if e != nil {
		return tls.Certificate{}, errors.New("请先为此地址生成或导入证书")
	}
	leaf, e := x509.ParseCertificate(pair.Certificate[0])
	if e != nil || now.Before(leaf.NotBefore) || !now.Before(leaf.NotAfter) || leaf.VerifyHostname(ip) != nil {
		return tls.Certificate{}, errors.New("证书已过期或与局域网地址不匹配")
	}
	return pair, nil
}
func exportIdentity(dir, ip string, server bool) (string, string, error) {
	c, e := loadIdentity(dir, ip)
	if e != nil {
		return "", "", e
	}
	if e = c.verify(ip, time.Now()); e != nil {
		return "", "", e
	}
	files := map[string][]byte{"root.crt": certPEM(c.root)}
	password := ""
	if server {
		password = rand.Text()
		pfx, e := pkcs12.Modern2023.WithIterations(100000).Encode(c.key, c.leaf, []*x509.Certificate{c.root}, password)
		if e != nil {
			return "", "", errors.New("服务器证书加密失败")
		}
		files["server.p12"] = pfx
		files["server.crt"] = certPEM(c.leaf)
	}
	path, e := saveFiles(filepath.Join(dir, "exports"), ip+"-", files)
	return path, password, e
}
func importIdentity(dir, raw string, contents []byte, password string, now time.Time, replace bool) (identity, error) {
	ip, e := certificateIP(raw)
	if e != nil {
		return identity{}, e
	}
	if len(contents) > 1<<20 || password == "" {
		return identity{}, errors.New("请检查证书包大小和口令")
	}
	k, leaf, chain, e := pkcs12.DecodeChain(contents, password)
	key, ok := k.(*ecdsa.PrivateKey)
	if e != nil || !ok || len(chain) != 1 {
		return identity{}, errors.New("请检查证书包和口令是否正确")
	}
	return storeIdentity(dir, ip, identity{leaf, chain[0], key}, now, replace)
}
