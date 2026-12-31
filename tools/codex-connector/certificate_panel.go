package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type certificatePanel struct {
	visible       bool
	previous      string
	lastInput     string
	nextUpdate    time.Time
	password      string
	passwordUntil time.Time
}

func initCertificatePanel() {
	startCertificateControls()
	widget(heading, 0, 22, 121, 440, 30, "生成 IP 证书")
	widget(button, backToSettings, 510, 117, 135, 33, "返回连接设置")
	widget(muted, 0, 22, 157, 625, 28, "填写运行连接助手的电脑 IP，可以是另一台电脑。生成证书不会开启网络连接。")
	widget(label, 0, 22, 197, 83, 25, "指定 IP")
	widget(field, certIPID, 106, 193, 200, 30, "")
	widget(label, 0, 323, 197, 70, 25, "有效期")
	widget(field, certDaysID, 392, 193, 65, 30, strconv.Itoa(maxDays))
	widget(label, 0, 464, 197, 22, 25, "天")
	widget(button, issueCertificate, 495, 190, 151, 34, "生成证书")
	widget(muted, 0, 22, 235, 620, 23, "可填 1 到 825 天，默认使用最长有效期。同一台电脑签发的证书共用一个根证书。")
	widget(label, certStatusID, 22, 265, 620, 47, "")
	widget(muted, certRootID, 22, 312, 620, 48, "")
	widget(heading, 0, 22, 370, 605, 28, "导出给其他电脑")
	widget(button, exportRoot, 21, 403, 154, 34, "导出根证书")
	widget(button, exportServer, 180, 403, 185, 34, "导出服务器证书包")
	widget(button, copyPassword, 372, 403, 145, 34, "复制导出口令")
	widget(muted, 0, 22, 446, 622, 40, "访问网页的电脑只需根证书。服务器证书包包含加密私钥，请将口令与文件分开传递。")
	widget(heading, 0, 22, 493, 615, 30, "在目标电脑导入")
	widget(muted, 0, 22, 528, 621, 26, "将 server.p12 放入证书目录，上方填入对应 IP，再输入导出口令。")
	widget(button, folder, 21, 564, 140, 34, "打开证书目录")
	widget(passwordField, certPasswordID, 171, 567, 299, 28, "")
	widget(button, importServer, 477, 564, 168, 34, "导入服务器证书")
	enable(copyPassword, false)
}

func (p *certificatePanel) clearSecret() {
	p.password = ""
	enable(copyPassword, false)
	setText(certPasswordID, "")
}
func (p *certificatePanel) refresh(hint *string) {
	if !p.visible {
		return
	}
	now := time.Now()
	ip, err := certificateIP(value(certIPID))
	input := value(certIPID) + "|" + value(certDaysID)
	if input != p.lastInput {
		*hint = ""
		p.lastInput = input
	}
	if p.password != "" && now.After(p.passwordUntil) {
		p.clearSecret()
		*hint = "导出口令已清除，如需新口令请重新导出。"
	}
	if ip == p.previous && now.Before(p.nextUpdate) {
		return
	}
	if ip != p.previous {
		p.clearSecret()
	}
	p.previous = ip
	p.nextUpdate = now.Add(time.Minute)
	var c identity
	valid := false
	info := "请输入目标电脑的局域网 IP。"
	rootInfo := ""
	if err == nil {
		c, err = loadIdentity(certFolder(), ip)
		if err != nil {
			info = err.Error()
		} else {
			err = c.verify(ip, now)
			valid = err == nil
			status := "有效"
			if err != nil {
				status = err.Error()
			}
			match := "与当前局域网 IP 不同，签发不受影响"
			if host, _, e := parseLAN(value(tlsID), ""); e == nil && host == ip+":17653" {
				match = "与当前局域网 IP 匹配"
			}
			info = fmt.Sprintf("%s  ·  %s  ·  到期 %s\n%s", ip, status, c.leaf.NotAfter.Local().Format("2006-01-02 15:04"), match)
			rootInfo = "根证书到期 " + c.root.NotAfter.Local().Format("2006-01-02") + "    SHA-256 指纹\n" + fingerprint(c.root)
		}
	}
	setText(certStatusID, info)
	setText(certRootID, rootInfo)
	enable(exportRoot, valid)
	enable(exportServer, valid)
	if ip != "" && hasIdentity(certFolder(), ip) {
		setText(issueCertificate, "重新生成")
	} else {
		setText(issueCertificate, "生成证书")
	}
}
func (p *certificatePanel) handle(action int) string {
	dir := certFolder()
	if dir == "" {
		return "证书目录不可用"
	}
	if action == manageCertificates || action == backToSettings {
		p.clearSecret()
		p.visible = action == manageCertificates
		if p.visible {
			if value(certIPID) == "" {
				if host, _, err := parseLAN(value(tlsID), ""); err == nil {
					setText(certIPID, strings.TrimSuffix(host, ":17653"))
				}
			}
			p.nextUpdate = time.Time{}
		}
		showCertificateControls(p.visible)
		return ""
	}
	if !p.visible {
		return ""
	}
	ip, e := certificateIP(value(certIPID))
	if e != nil {
		return e.Error()
	}
	switch action {
	case issueCertificate, importServer:
		replace := hasIdentity(dir, ip)
		if replace && !ask("更换 "+ip+" 当前使用的证书吗？原证书会保留，重新应用设置后使用新证书。") {
			return "未更换证书。"
		}
		if !replace {
			if _, err := os.Stat(filepath.Join(dir, "server.crt")); err == nil && !ask("已有管理员证书。继续后，"+ip+" 将优先使用新证书，原文件不会被覆盖。") {
				return "已取消。"
			}
		}
		if action == issueCertificate {
			_, e = issueIP(dir, ip, number(certDaysID), time.Now(), replace)
		} else {
			pass := value(certPasswordID)
			setText(certPasswordID, "")
			file, err := os.Open(filepath.Join(dir, "server.p12"))
			if err != nil {
				return "请先把 server.p12 放进证书目录。"
			}
			data, err := io.ReadAll(io.LimitReader(file, (1<<20)+1))
			file.Close()
			if err != nil {
				return "无法读取证书包。"
			}
			_, e = importIdentity(dir, ip, data, pass, time.Now(), replace)
		}
		if e != nil {
			return e.Error()
		}
		p.clearSecret()
		p.nextUpdate = time.Time{}
		return "证书已保存。请在运行服务的电脑上选择 HTTPS 并核对局域网地址，再点“应用设置”。"
	case exportRoot, exportServer:
		server := action == exportServer
		if server && !ask("为 "+ip+" 导出加密的服务器私钥及证书？请只发送给该服务器的管理员。") {
			return "已取消导出。"
		}
		path, pass, err := exportIdentity(dir, ip, server)
		if err != nil {
			return err.Error()
		}
		if server {
			p.password = pass
			p.passwordUntil = time.Now().Add(5 * time.Minute)
			enable(copyPassword, true)
		}
		openDirectory(path)
		if server {
			return "已导出 server.p12。请在 5 分钟内复制导出口令。离开本页将清除口令。"
		}
		return "已导出 root.crt。请在信任证书前核对指纹。"
	case copyPassword:
		if p.password == "" || time.Now().After(p.passwordUntil) {
			p.clearSecret()
			return "口令已清除，请重新导出。"
		}
		copyText(p.password)
		return "口令已复制。请单独安全发送，使用后清除剪贴板。"
	}
	return ""
}
