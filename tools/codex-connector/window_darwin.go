package main

/*
#cgo LDFLAGS: -framework Cocoa
#include <stdlib.h>
void begin(int,int);
void make(int,int,int,int,int,int,const char*);
void clearChoicesNative(int);
void addChoiceNative(int,const char*);
void chooseNative(int,int);
int selectionNative(int);
void startCertificateControls(void);
void showCertificateControls(int);
void show(void);
int step(void);
void title(int,const char*);
void enableWidget(int,int);
char* readValue(int);
int checkedWidget(int);
void setCheckedWidget(int,int);
void copyValue(const char*);
int alert(const char*,int);
*/
import "C"
import (
	"os/exec"
	"unsafe"
)

func prepare(*exec.Cmd)                  {}
func installIfNeeded() bool              { return true }
func withText(s string, f func(*C.char)) { p := C.CString(s); defer C.free(unsafe.Pointer(p)); f(p) }
func beginWindow(w, h int)               { C.begin(C.int(w), C.int(h)) }
func widget(kind, id, x, y, w, h int, text string) {
	withText(text, func(p *C.char) { C.make(C.int(kind), C.int(id), C.int(x), C.int(y), C.int(w), C.int(h), p) })
}
func showWindow()              { C.show() }
func nextAction() int          { return int(C.step()) }
func setText(id int, s string) { withText(s, func(p *C.char) { C.title(C.int(id), p) }) }
func enable(id int, on bool) {
	v := 0
	if on {
		v = 1
	}
	C.enableWidget(C.int(id), C.int(v))
}
func value(id int) string {
	p := C.readValue(C.int(id))
	defer C.free(unsafe.Pointer(p))
	return C.GoString(p)
}
func checked(id int) bool { return C.checkedWidget(C.int(id)) != 0 }
func copyText(s string)   { withText(s, func(p *C.char) { C.copyValue(p) }) }
func notify(s string)     { withText(s, func(p *C.char) { C.alert(p, 0) }) }
func ask(s string) bool {
	var yes bool
	withText(s, func(p *C.char) { yes = C.alert(p, 1) != 0 })
	return yes
}

func clearChoices(id int) { C.clearChoicesNative(C.int(id)) }
func addChoice(id int, label string) {
	withText(label, func(p *C.char) { C.addChoiceNative(C.int(id), p) })
}
func choose(id, index int) { C.chooseNative(C.int(id), C.int(index)) }
func selection(id int) int { return int(C.selectionNative(C.int(id))) }

func startCertificateControls() { C.startCertificateControls() }
func showCertificateControls(on bool) {
	if on {
		C.showCertificateControls(1)
	} else {
		C.showCertificateControls(0)
	}
}

func setChecked(id int, on bool) {
	var state C.int
	if on {
		state = 1
	}
	C.setCheckedWidget(C.int(id), state)
}
