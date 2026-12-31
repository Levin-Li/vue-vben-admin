package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
)

const (
	label = iota
	heading
	field
	button
	toggle
	muted
	combo
	passwordField
	readOnlyField
)
const (
	stateID = 21 + iota
	addressID
	_ // Preserve native certificate field IDs.
	tlsID
	ipsID
	lanID
	hintID
	keyNameID
	keyListID
	pageListID
	countsID
	clientsID
	parallelID
	queueID
	actualOriginID
	certIPID
	certDaysID
	certStatusID
	certRootID
	certPasswordID
	modelListID
	refreshModels
	copyModel
	settingsFolder
	settingsPathID
	protocolID
)

// 下拉选项决定协议，粘贴地址不能绕过明文确认。
func lanURL(raw string, plain bool) string {
	raw = strings.TrimSuffix(strings.TrimSpace(raw), "/")
	if strings.HasPrefix(raw, "https://") || strings.HasPrefix(raw, "http://") {
		_, raw, _ = strings.Cut(raw, "://")
	}
	if plain {
		return "http://" + raw
	}
	return "https://" + raw
}

func initWindow(n networkSettings, l limits) {
	lan := n.Address
	if lan == "" {
		lan = suggestion()
	}
	beginWindow(670, 696)
	widget(heading, stateID, 22, 13, 497, 29, "等待网页连接")
	widget(button, quit, 535, 10, 112, 32, "退出助手")
	widget(readOnlyField, actualOriginID, 22, 44, 625, 26, "")
	widget(button, grant, 21, 73, 110, 33, "允许连接")
	widget(button, refuse, 135, 73, 74, 33, "拒绝")
	widget(combo, pageListID, 219, 74, 306, 30, "")
	widget(button, dropPage, 530, 73, 118, 33, "断开网页")
	widget(heading, 0, 22, 120, 117, 28, "连接设置")
	widget(label, addressID, 142, 124, 386, 24, "")
	widget(button, copyAddress, 530, 117, 118, 33, "复制地址")
	widget(muted, 0, 22, 162, 625, 23, "每个网页都要单独确认。请核对网站、设备和六位数字，拒绝陌生请求。")
	widget(toggle, lanID, 22, 193, 325, 27, "允许局域网连接（重启时恢复）")
	widget(label, 0, 358, 195, 78, 26, "连接协议")
	widget(combo, protocolID, 440, 190, 205, 30, "")
	addChoice(protocolID, "HTTPS（加密）")
	addChoice(protocolID, "HTTP（明文）")
	if strings.HasPrefix(lan, "http://") {
		choose(protocolID, 1)
	} else {
		choose(protocolID, 0)
	}
	widget(label, 0, 22, 234, 102, 23, "局域网地址")
	widget(field, tlsID, 127, 229, 515, 29, lan)
	widget(label, 0, 22, 268, 102, 23, "IP 白名单")
	widget(field, ipsID, 127, 263, 515, 29, n.IPs)
	setChecked(lanID, n.Enabled)
	widget(muted, 0, 22, 299, 625, 23, "多个 IP 用逗号分隔。开启局域网后，留空表示所有局域网设备都可申请连接。")
	widget(button, save, 21, 324, 115, 32, "应用设置")
	widget(button, folder, 140, 324, 139, 32, "打开证书目录")
	widget(button, manageCertificates, 286, 324, 144, 32, "生成 IP 证书")
	widget(muted, 0, 441, 330, 205, 26, "可为其他电脑签发")
	widget(heading, 0, 22, 371, 148, 26, "使用限制")
	widget(muted, countsID, 153, 375, 491, 24, "")
	widget(label, 0, 22, 410, 120, 26, "最多在线客户端")
	widget(field, clientsID, 143, 406, 53, 28, strconv.Itoa(l.clients))
	widget(label, 0, 213, 410, 79, 26, "同时处理")
	widget(field, parallelID, 292, 406, 51, 28, strconv.Itoa(l.parallel))
	widget(label, 0, 364, 410, 78, 26, "排队上限")
	widget(field, queueID, 446, 406, 52, 28, strconv.Itoa(l.queue))
	widget(button, applyLimits, 530, 403, 118, 33, "应用限制")
	widget(heading, 0, 22, 454, 300, 29, "OpenAI 兼容接口")
	widget(button, copyAPI, 505, 451, 143, 33, "复制接口地址")
	widget(label, 0, 22, 499, 105, 25, "客户端名称")
	widget(field, keyNameID, 127, 494, 324, 30, "")
	widget(button, createKey, 460, 492, 188, 33, "新增独立 API Key")
	widget(combo, keyListID, 22, 536, 287, 32, "")
	widget(button, copyKey, 315, 534, 108, 33, "复制 Key")
	widget(button, resetKey, 426, 534, 106, 33, "重置 Key")
	widget(button, revoke, 535, 534, 113, 33, "停用 Key")
	widget(label, 0, 22, 582, 78, 26, "模型 ID")
	widget(combo, modelListID, 101, 576, 295, 32, "")
	widget(button, refreshModels, 401, 574, 90, 33, "刷新")
	widget(button, copyModel, 495, 574, 153, 33, "复制模型 ID")
	widget(label, 0, 22, 617, 79, 24, "保存位置")
	dir := "目录不可用"
	if path := localStore().path; path != "" {
		dir = filepath.Dir(path)
	}
	widget(readOnlyField, settingsPathID, 101, 613, 430, 27, dir)
	widget(button, settingsFolder, 535, 610, 113, 33, "打开目录")
	widget(label, hintID, 22, 647, 624, 44, "")
	initCertificatePanel()
	showWindow()
}
func openCertFolder() {
	p := certFolder()
	if p == "" || os.MkdirAll(p, 0700) != nil {
		notify("无法打开证书目录。")
		return
	}
	openDirectory(p)
}
func openDirectory(p string) {
	program := "/usr/bin/open"
	if runtime.GOOS == "windows" {
		program = "explorer.exe"
	}
	if exec.Command(program, p).Run() != nil {
		notify("证书目录：" + p)
	}
}
func number(id int) int {
	n, err := strconv.Atoi(strings.TrimSpace(value(id)))
	if err != nil {
		return -1
	}
	return n
}
func selectedID(ids []string, i int) string {
	if i < 0 || i >= len(ids) {
		return ""
	}
	return ids[i]
}
func setChoices(id int, ids []string, labels map[string]string, prev []string, empty string) []string {
	slices.Sort(ids)
	if prev != nil && slices.Equal(prev, ids) {
		return prev
	}
	old := selectedID(prev, selection(id))
	clearChoices(id)
	if len(ids) == 0 {
		addChoice(id, empty)
	}
	for _, key := range ids {
		addChoice(id, labels[key])
	}
	choose(id, max(0, slices.Index(ids, old)))
	enable(id, len(ids) > 0)
	return ids
}

func (b *bridge) runWindow(restoreErr error) {
	initWindow(b.savedLAN, b.limit)
	plain := selection(protocolID) == 1
	var picker modelPicker
	picker.refresh(b)
	var certUI certificatePanel
	var previous string
	hint := "独立 Key 自动加密保存。所有客户端共用你的 ChatGPT 额度，网页仍需配对。"
	if restoreErr != nil {
		hint = restoreErr.Error()
		if restoreErr != errRestore {
			hint = "局域网恢复失败，仅本机运行。" + hint
		}
		notify(hint)
	}
	var shownDecision chan bool
	var pageIDs, keys []string
	for b.root.Err() == nil {
		picker.update()
		b.mu.Lock()
		b.prune()
		status := "等待网页连接"
		pages, clients := []string{}, []string{}
		labels := map[string]string{}
		for id, c := range b.clients {
			labels[id] = c.label
			if c.secret != "" {
				clients = append(clients, id)
			} else {
				pages = append(pages, id)
			}
		}
		if len(pages) > 0 {
			status = fmt.Sprintf("已连接 %d 个网页", len(pages))
		}
		prompt, decision := b.code, b.decision
		if prompt != "" {
			status = "请核对数字 " + prompt + "　来自 " + b.peer
		}
		endpoint := "http://" + address
		mode := "仅本机"
		if b.lan != nil {
			endpoint = lanURL(b.lanAddr, b.lanHTTP)
			mode = "指定设备"
			if len(b.allow) == 0 {
				mode = "全部局域网"
			}
		}
		origin := "等待网页申请，连接前请核对网站"
		if prompt != "" {
			origin = "申请网站 " + b.origin
		}
		counts := fmt.Sprintf("网页 %d · 访问码 %d · 占用 %d/%d · 处理中 %d · 排队 %d", len(pages), len(clients), len(b.clients), b.limit.clients, len(b.running), len(b.queue))
		b.mu.Unlock()
		pageIDs = setChoices(pageListID, pages, labels, pageIDs, "暂无配对网页")
		keys = setChoices(keyListID, clients, labels, keys, "尚未开启")
		active := mode + " · " + endpoint
		state := status + active + counts + hint + origin
		if state != previous || shownDecision != decision {
			setText(stateID, status)
			setText(actualOriginID, origin)
			setText(addressID, active)
			setText(countsID, counts)
			setText(hintID, hint)
			enable(grant, prompt != "")
			enable(refuse, prompt != "")
			enable(dropPage, len(pages) > 0)
			enable(save, prompt == "")
			for _, id := range []int{copyKey, resetKey, revoke} {
				enable(id, len(keys) > 0)
			}
			previous = state
			shownDecision = decision
		}
		certUI.refresh(&hint)
		action := nextAction()
		if next := selection(protocolID) == 1; next != plain {
			plain = next
			setText(tlsID, lanURL(value(tlsID), plain))
			if plain {
				hint = "HTTP 不加密，API Key 和对话可能被截获。仅在可信局域网使用，应用设置后生效。"
			} else {
				hint = "HTTPS 需要匹配此 IP 的证书，应用设置后生效。"
			}
		}
		if action >= manageCertificates && action <= backToSettings {
			// 输入和点击可能在同一轮事件到达，先清理上次输入的提示。
			certUI.refresh(&hint)
			hint = certUI.handle(action)
			previous = ""
			continue
		}
		if action == 0 {
			continue
		}
		keyID := selectedID(keys, selection(keyListID))
		switch action {
		case quit:
			return
		case grant, refuse:
			b.mu.Lock()
			if shownDecision != nil && shownDecision == b.decision {
				select {
				case b.decision <- action == grant:
				default:
				}
			}
			b.mu.Unlock()
		case save:
			lan, ips, on := value(tlsID), value(ipsID), checked(lanID)
			draft := networkSettings{on, lanURL(lan, plain), strings.TrimSpace(ips)}
			if on {
				if _, _, err := parseLAN(draft.Address, draft.IPs); err != nil {
					hint = err.Error()
					continue
				}
			}
			var warnings []string
			if on && plain {
				warnings = append(warnings, "HTTP 将明文传输 API Key、对话和工具数据，可能被截获或篡改。仅限可信网络。")
			}
			if on && draft.IPs == "" {
				warnings = append(warnings, "白名单为空，所有私网设备均可申请连接。")
			}
			if len(keys)+len(pages) > 0 {
				warnings = append(warnings, "应用后断开网页并取消在途请求。原 Key 保留，适用于新范围。")
			}
			if len(warnings) > 0 && !ask(strings.Join(warnings, "\n")+"\n确认保存并应用吗？") {
				continue
			}
			setText(tlsID, draft.Address)
			if err := b.applyNetwork(draft); err != nil {
				hint = "当前仅本机运行，下次启动仍使用上次保存的设置。" + err.Error()
			} else {
				hint = "设置已保存，下次启动自动恢复。网页请重新配对。"
			}
		case applyLimits:
			l := limits{number(clientsID), number(parallelID), number(queueID)}
			if b.setLimits(l) {
				hint = "使用限制已保存，已有连接与任务不受影响。"
			} else if validLimits(l) {
				hint = errSave.Error()
			} else {
				hint = "最多在线客户端为 1 到 1000，同时处理 1 到 32，排队上限 0 到 1000。"
			}
		case copyAddress:
			copyText(endpoint)
			hint = "已复制连接地址"
		case refreshModels:
			picker.refresh(b)
			hint = ""
		case copyModel:
			if id := selectedID(picker.ids, selection(modelListID)); id != "" && picker.pending == nil {
				copyText(id)
				hint = "已复制模型 ID：" + id
			}
		case copyAPI:
			copyText(endpoint + "/v1")
			hint = "已复制 OpenAI 兼容地址"
		case createKey, resetKey:
			name := strings.TrimSpace(value(keyNameID))
			if action == resetKey {
				if keyID == "" || !ask("重置 "+labels[keyID]+" 的 Key？原 Key 将立即失效。") {
					continue
				}
				name = labels[keyID]
			}
			if _, err := b.newKey(name, action == resetKey); err != nil {
				hint = err.Error()
			} else {
				hint = "已为 " + name + " 加密保存 API Key，请点击复制。"
				if action == createKey {
					setText(keyNameID, "")
					clients = append(clients, "api:"+name)
					labels["api:"+name] = name
					keys = setChoices(keyListID, clients, labels, keys, "尚未开启")
					choose(keyListID, slices.Index(keys, "api:"+name))
				}
			}
		case copyKey:
			b.mu.Lock()
			key := b.clients[keyID].secret
			b.mu.Unlock()
			if key != "" {
				copyText(key)
				hint = "已复制 " + labels[keyID] + " 的 API Key，请妥善保管。"
			}
		case dropPage, revoke:
			id := keyID
			if action == dropPage {
				id = selectedID(pageIDs, selection(pageListID))
			}
			if id != "" && ask("断开或停用 "+labels[id]+"？此客户端的任务也会停止。") {
				if err := b.disconnect(id); err != nil {
					hint = err.Error()
					continue
				}
				hint = labels[id] + " 已断开或停用。"
			}
		case settingsFolder:
			if b.store.prepareDir() != nil {
				hint = "无法打开保存目录，请检查目录权限。"
				continue
			}
			openDirectory(filepath.Dir(b.store.path))
		case folder:
			openCertFolder()
		}
	}
}
