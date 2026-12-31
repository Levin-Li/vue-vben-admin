package main

import (
	"fmt"
	"os"
	"os/exec"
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
)

func initWindow(lan string) {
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
	widget(toggle, lanID, 22, 193, 600, 27, "允许局域网连接（默认仅本机）")
	widget(label, 0, 22, 234, 102, 23, "加密地址")
	widget(field, tlsID, 127, 229, 515, 29, lan)
	widget(label, 0, 22, 268, 102, 23, "IP 白名单")
	widget(field, ipsID, 127, 263, 515, 29, "")
	widget(muted, 0, 22, 299, 625, 23, "多个 IP 用逗号分隔。开启局域网后，留空表示所有局域网设备都可申请连接。")
	widget(button, save, 21, 324, 115, 32, "应用设置")
	widget(button, folder, 140, 324, 139, 32, "打开证书目录")
	widget(button, manageCertificates, 286, 324, 144, 32, "生成 IP 证书")
	widget(muted, 0, 441, 330, 205, 26, "可为其他电脑签发")
	widget(heading, 0, 22, 371, 148, 26, "使用限制")
	widget(muted, countsID, 153, 375, 491, 24, "")
	widget(label, 0, 22, 410, 120, 26, "最多在线客户端")
	widget(field, clientsID, 143, 406, 53, 28, "10")
	widget(label, 0, 213, 410, 79, 26, "同时处理")
	widget(field, parallelID, 292, 406, 51, 28, "2")
	widget(label, 0, 364, 410, 78, 26, "排队上限")
	widget(field, queueID, 446, 406, 52, 28, "8")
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
	widget(muted, 0, 22, 611, 625, 24, "网页无需 Key。独立 Key 退出后失效，所有客户端共用你的 ChatGPT 额度。")
	widget(label, hintID, 22, 640, 624, 47, "")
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

func (b *bridge) runWindow() {
	initWindow(suggestion())
	var picker modelPicker
	picker.refresh(b)
	var certUI certificatePanel
	var previous, hint string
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
			endpoint = "https://" + b.lanAddr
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
			if on && strings.TrimSpace(ips) == "" && !ask("白名单为空，局域网内任何设备都能发起连接。网页仍须确认，兼容客户端仍须使用 API Key。继续吗？") {
				continue
			}
			if len(keys)+len(pages) > 0 && !ask("应用设置将断开所有网页并停用全部访问码，继续吗？") {
				continue
			}
			if err := b.configure(strings.TrimRight(strings.TrimSpace(lan), "/"), ips, on); err != nil {
				hint = err.Error()
			} else {
				hint = "设置已应用，请重新连接。"
			}
		case applyLimits:
			if b.setLimits(limits{number(clientsID), number(parallelID), number(queueID)}) {
				hint = "使用限制已更新，已有连接与任务不受影响。"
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
				hint = "已为 " + name + " 生成 API Key，请点击复制。"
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
				b.mu.Lock()
				b.remove(id)
				b.mu.Unlock()
				hint = labels[id] + " 已断开或停用。"
			}
		case folder:
			openCertFolder()
		}
	}
}
