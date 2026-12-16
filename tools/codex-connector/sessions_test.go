package main

import (
	"context"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func pairTest(t *testing.T, b *bridge, key string) {
	t.Helper()
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() { done <- hit(b, "/pair", "{}", key) }()
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		b.mu.Lock()
		answer := b.decision
		b.mu.Unlock()
		if answer != nil {
			answer <- true
			if w := <-done; !strings.Contains(w.Body.String(), "models") {
				t.Fatal(w.Body.String())
			}
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("pairing not offered")
}

func TestSeparatePagesAndLimits(t *testing.T) {
	b := demo()
	pairTest(t, b, page)
	other := "bbbb1111-abbb-4567-9876-bbbb00000000"
	pairTest(t, b, other)
	if !b.setLimits(limits{1, 2, 8}) {
		t.Fatal("change limit")
	}
	if _, e := b.newKey("overflow", false); e == nil {
		t.Fatal("did not enforce capacity")
	}
	for _, key := range []string{page, other} {
		if w := hit(b, "/models", "{}", key); w.Code != 200 {
			t.Fatal("existing page evicted")
		}
	}
	hit(b, "/disconnect", "{}", page)
	if hit(b, "/models", "{}", page).Code != 403 || hit(b, "/models", "{}", other).Code != 200 {
		t.Fatal("disconnect not isolated")
	}
	if b.setLimits(limits{0, 1, 1}) || b.setLimits(limits{2, 0, 1}) || b.setLimits(limits{2, 2, -1}) {
		t.Fatal("invalid limits")
	}
}

func TestIndependentClients(t *testing.T) {
	b := demo()
	original := b.run
	keys := make([]string, 3)
	for i := range keys {
		var err error
		keys[i], err = b.newKey(fmt.Sprint(i), false)
		if err != nil {
			t.Fatal(err)
		}
	}
	if keys[0] == keys[1] {
		t.Fatal("reused key")
	}
	if _, err := b.newKey("0", false); err == nil {
		t.Fatal("duplicate accepted")
	}
	b.setLimits(limits{3, 2, 1})
	started := make(chan string, 4)
	release := make(chan struct{})
	b.run = func(ctx context.Context, req *request, emit func(event) bool) ([]model, string) {
		if req == nil {
			return original(ctx, req, emit)
		}
		text := req.Messages[0].Content
		started <- text
		select {
		case <-ctx.Done():
			return nil, "stopped"
		case <-release:
			emit(event{"delta": text})
			return nil, ""
		}
	}
	call := func(i int) *httptest.ResponseRecorder {
		return hit(b, "/v1/responses", fmt.Sprintf(`{"model":"fixture","input":"case%d"}`, i), keys[i])
	}
	out := make([]chan *httptest.ResponseRecorder, 3)
	for i := range out {
		out[i] = make(chan *httptest.ResponseRecorder, 1)
		go func() { out[i] <- call(i) }()
		if i < 2 {
			select {
			case <-started:
			case <-time.After(2 * time.Second):
				t.Fatal("not running concurrently")
			}
		}
	}
	for i := 0; i < 1000; i++ {
		b.mu.Lock()
		n := len(b.queue)
		b.mu.Unlock()
		if n == 1 {
			break
		}
		time.Sleep(time.Millisecond)
	}
	if hit(b, "/v1/models", "", keys[2]).Code != 429 {
		t.Fatal("queue limit")
	}
	fresh, err := b.newKey("0", true)
	if err != nil {
		t.Fatal(err)
	}
	if w := <-out[0]; w.Code != 503 {
		t.Fatal("reset did not cancel work")
	}
	if got := <-started; got != "case2" {
		t.Fatal("queue order")
	}
	close(release)
	for _, i := range []int{1, 2} {
		w := <-out[i]
		if w.Code != 200 || !strings.Contains(w.Body.String(), fmt.Sprint("case", i)) {
			t.Fatal("other client interrupted or mixed")
		}
	}
	if hit(b, "/v1/models", "", keys[0]).Code != 401 || hit(b, "/v1/models", "", fresh).Code != 200 {
		t.Fatal("rotation")
	}
	b.mu.Lock()
	b.remove("api:1")
	b.mu.Unlock()
	if hit(b, "/v1/models", "", keys[1]).Code != 401 || hit(b, "/v1/models", "", keys[2]).Code != 200 {
		t.Fatal("revoke")
	}
}
