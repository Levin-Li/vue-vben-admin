package main

import (
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

var user = syscall.NewLazyDLL("user32.dll")
var kernel = syscall.NewLazyDLL("kernel32.dll")
var mainWindow uintptr
var controls [64]uintptr
var ordinary, certs []uintptr
var certificateControls bool
var pendingAction int
var fonts [2]uintptr

type windowClass struct {
	Style                                          uint32
	Callback                                       uintptr
	ClassBytes, WindowBytes                        int32
	Instance, Icon, Cursor, Background, Menu, Name uintptr
}
type winMsg struct {
	H       uintptr
	ID      uint32
	W, L    uintptr
	Time    uint32
	X, Y    int32
	Private uint32
}

func call(name string, args ...uintptr) uintptr {
	v, _, _ := user.NewProc(name).Call(args...)
	return v
}
func ptr(s string) *uint16  { p, _ := syscall.UTF16PtrFromString(s); return p }
func prepare(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }
func dialog(text string, flags uintptr) uintptr {
	a, b := ptr(text), ptr("连接助手 · Codex")
	v, _, _ := user.NewProc("MessageBoxW").Call(mainWindow, uintptr(unsafe.Pointer(a)), uintptr(unsafe.Pointer(b)), flags)
	return v
}
func notify(s string)   { dialog(s, 64) }
func ask(s string) bool { return dialog(s, 0x124) == 6 }
func installIfNeeded() bool {
	exe, e := os.Executable()
	if e != nil {
		return false
	}
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		return true
	}
	dest := filepath.Join(base, "LevinConnector", "LevinConnector.exe")
	if strings.EqualFold(dest, exe) {
		return true
	}
	if !ask("要安装到个人目录并启动连接助手吗？选择“否”则仅运行本次。\n" + dest) {
		return true
	}
	if os.MkdirAll(filepath.Dir(dest), 0700) != nil {
		return true
	}
	src, e := os.Open(exe)
	if e != nil {
		return true
	}
	defer src.Close()
	temp, e := os.CreateTemp(filepath.Dir(dest), "setup-*.tmp")
	if e != nil {
		return true
	}
	defer os.Remove(temp.Name())
	_, e = io.Copy(temp, src)
	closeErr := temp.Close()
	if e != nil || closeErr != nil || os.Rename(temp.Name(), dest) != nil {
		notify("安装未完成，请关闭旧版后再试。")
		return false
	}
	if exec.Command(dest).Start() != nil {
		notify("请手动打开 " + dest)
	}
	return false
}
func procedure(hwnd, msg, w, l uintptr) uintptr {
	switch msg {
	case 0x111:
		id := int(w & 65535)
		if (id > 0 && id <= backToSettings) || id == refreshModels || id == copyModel || id == settingsFolder {
			pendingAction = id
		}
		return 0
	case 0x10, 2:
		pendingAction = quit
		return 0
	}
	return call("DefWindowProcW", hwnd, msg, w, l)
}
func create(kind, text string, style uintptr, x, y, w, h int, parent, id uintptr) uintptr {
	a, b := ptr(kind), ptr(text)
	v, _, _ := user.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(a)), uintptr(unsafe.Pointer(b)), style, uintptr(x), uintptr(y), uintptr(w), uintptr(h), parent, id, 0, 0)
	return v
}
func beginWindow(w, h int) {
	name := ptr("LevinAssistantWindow")
	module, _, _ := kernel.NewProc("GetModuleHandleW").Call(0)
	wc := windowClass{Callback: syscall.NewCallback(procedure), Instance: module, Cursor: call("LoadCursorW", 0, 32512), Background: 6, Name: uintptr(unsafe.Pointer(name))}
	user.NewProc("RegisterClassW").Call(uintptr(unsafe.Pointer(&wc)))
	x := (int(call("GetSystemMetrics", 0)) - w) / 2
	y := max(0, (int(call("GetSystemMetrics", 1))-h)/2-18)
	mainWindow = create("LevinAssistantWindow", "连接助手 · Codex", 0x00ca0000, x, y, w+16, h+40, 0, 0)
	if mainWindow == 0 {
		notify("无法打开窗口")
		os.Exit(1)
	}
	for i := range fonts {
		family := ptr("Microsoft YaHei UI")
		fonts[i], _, _ = syscall.NewLazyDLL("gdi32.dll").NewProc("CreateFontW").Call(uintptr(17+5*i), 0, 0, 0, uintptr(400+200*i), 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(family)))
	}
	call("SetTimer", mainWindow, 1, 175, 0)
}
func widget(kind, id, x, y, w, h int, text string) {
	style := uintptr(0x50000000)
	class := "STATIC"
	switch kind {
	case combo:
		class = "COMBOBOX"
		style |= 0x00210003
		h = 200
	case passwordField:
		class = "EDIT"
		style |= 0x008100a0
	case readOnlyField:
		class = "EDIT"
		style |= 0x00810880 // selectable, read-only, horizontal scrolling
	case field:
		class = "EDIT"
		style |= 0x00810080
	case toggle:
		class = "BUTTON"
		style |= 0x10003
	case button:
		class = "BUTTON"
		style |= 0x10000
	}
	control := create(class, text, style, x, y, w, h, mainWindow, uintptr(id))
	if certificateControls {
		certs = append(certs, control)
		call("ShowWindow", control, 0)
	} else if y >= 117 && y < 625 {
		ordinary = append(ordinary, control)
	}
	font := fonts[0]
	if kind == heading {
		font = fonts[1]
	}
	call("SendMessageW", control, 0x30, font, 1)
	if id > 0 {
		controls[id] = control
	}
}
func showWindow() { call("ShowWindow", mainWindow, 5); call("UpdateWindow", mainWindow) }
func nextAction() int {
	var msg winMsg
	r, _, _ := user.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
	if int32(r) <= 0 {
		return quit
	}
	if call("IsDialogMessageW", mainWindow, uintptr(unsafe.Pointer(&msg))) == 0 {
		call("TranslateMessage", uintptr(unsafe.Pointer(&msg)))
		call("DispatchMessageW", uintptr(unsafe.Pointer(&msg)))
	}
	a := pendingAction
	pendingAction = 0
	return a
}
func value(id int) string {
	buf := make([]uint16, 4096)
	user.NewProc("GetWindowTextW").Call(controls[id], uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	return syscall.UTF16ToString(buf)
}
func checked(id int) bool { return call("SendMessageW", controls[id], 0xf0, 0, 0) == 1 }
func enable(id int, yes bool) {
	on := uintptr(0)
	if yes {
		on = 1
	}
	if id == grant && yes && call("IsIconic", mainWindow) != 0 {
		call("ShowWindow", mainWindow, 9)
	}
	call("EnableWindow", controls[id], on)
}
func setText(id int, s string) {
	p := ptr(s)
	user.NewProc("SetWindowTextW").Call(controls[id], uintptr(unsafe.Pointer(p)))
}
func copyText(s string) {
	if call("OpenClipboard", mainWindow) == 0 {
		notify("剪贴板忙，请重试。")
		return
	}
	defer call("CloseClipboard")
	data, _ := syscall.UTF16FromString(s)
	handle, _, _ := kernel.NewProc("GlobalAlloc").Call(2, uintptr(len(data)*2))
	if handle == 0 {
		return
	}
	p, _, _ := kernel.NewProc("GlobalLock").Call(handle)
	if p != 0 {
		kernel.NewProc("lstrcpyW").Call(p, uintptr(unsafe.Pointer(&data[0])))
		kernel.NewProc("GlobalUnlock").Call(handle)
		call("EmptyClipboard")
		if call("SetClipboardData", 13, handle) != 0 {
			return
		}
	}
	kernel.NewProc("GlobalFree").Call(handle)
	notify("复制失败，请重试。")
}

func clearChoices(id int) { call("SendMessageW", controls[id], 0x14b, 0, 0) }
func addChoice(id int, label string) {
	s := ptr(label)
	user.NewProc("SendMessageW").Call(controls[id], 0x143, 0, uintptr(unsafe.Pointer(s)))
}
func choose(id, index int) { call("SendMessageW", controls[id], 0x14e, uintptr(index), 0) }
func selection(id int) int { return int(call("SendMessageW", controls[id], 0x147, 0, 0)) }

func startCertificateControls() { certificateControls = true }
func showCertificateControls(on bool) {
	hide, show := ordinary, certs
	if !on {
		hide, show = show, hide
	}
	for _, v := range hide {
		call("ShowWindow", v, 0)
	}
	for _, v := range show {
		call("ShowWindow", v, 5)
	}
	if on {
		call("SetFocus", controls[certIPID])
	}
}
func setChecked(id int, on bool) {
	var state uintptr
	if on {
		state = 1
	}
	call("SendMessageW", controls[id], 0xf1, state, 0)
}
