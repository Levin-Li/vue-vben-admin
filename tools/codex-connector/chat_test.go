package main

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

const chatPath = "/v1/chat/completions"
const basicChat = `{"model":"fixture","messages":[{"role":"user","content":"status"}]`
const fnList = `,"tools":[{"type":"function","function":{"name":"read_status","description":"read status","parameters":{"type":"object","properties":{"id":{"type":"string"}},"required":["id"]}}}]`

func TestHarnessOptions(t *testing.T) {
	b := demo()
	key, _ := b.newKey("client", false)
	for _, test := range []struct {
		extra string
		code  int
		field string
	}{
		{`,"stream":true,"stream_options":{"include_usage":true},"max_completion_tokens":2048,"temperature":0.3,"store":false}`, 200, "[DONE]"},
		{`,"n":2}`, 400, "n"},
		{`,"top_k":3}`, 400, "top_k"},
		{`,"temperature":3}`, 400, "temperature"},
		{`,"max_tokens":5,"max_completion_tokens":6}`, 400, "max_tokens"},
		{fnList + `,"tool_choice":{"type":"function","function":{"name":"not_declared"}}}`, 400, "tool_choice"},
		{`,"stream_options":{} }`, 400, "stream_options"},
		{`,"tools":[]}`, 200, "一二"},
		{`,"model":}`, 400, "invalid_json"},
	} {
		r := hit(b, chatPath, basicChat+test.extra, key)
		if r.Code != test.code || !strings.Contains(r.Body.String(), test.field) {
			t.Errorf("%s: %d %s", test.extra, r.Code, r.Body.String())
		}
	}
}
func TestHarnessCalls(t *testing.T) {
	b := demo()
	key, _ := b.newKey("client", false)
	b.run = func(_ context.Context, r *request, emit func(event) bool) ([]model, string) {
		if r.functions == nil {
			t.Fatal("missing function contract")
		}
		r.usage = &tokenStats{InputTokens: 9, OutputTokens: 4, TotalTokens: 13}
		if len(r.Messages) > 1 {
			if !strings.Contains(r.Messages[len(r.Messages)-1].Content, "actual-result") {
				t.Fatal("missing tool result")
			}
			emit(event{"delta": "returned"})
			return nil, ""
		}
		if !r.acceptDecision(`{"content":"","calls":[{"name":"read_status","arguments":"{\"id\":\"abc\"}"}]}`, emit) {
			t.Fatal("valid decision failed")
		}
		return nil, ""
	}
	response := hit(b, chatPath, basicChat+fnList+`,"tool_choice":"required"}`, key)
	var data struct {
		Choices []struct {
			Message json.RawMessage
			Finish  string `json:"finish_reason"`
		}
	}
	if json.Unmarshal(response.Body.Bytes(), &data) != nil || len(data.Choices) != 1 || data.Choices[0].Finish != "tool_calls" {
		t.Fatal(response.Body.String())
	}
	var msg inputMessage
	if json.Unmarshal(data.Choices[0].Message, &msg) != nil || len(msg.Calls) != 1 || msg.Calls[0].ID == "" {
		t.Fatal("bad call")
	}
	next := basicChat[:len(basicChat)-1] + "," + string(data.Choices[0].Message) + `,{"role":"tool","tool_call_id":"` + msg.Calls[0].ID + `","content":"actual-result"}]` + fnList + "}"
	if r := hit(b, chatPath, next, key); r.Code != 200 || !strings.Contains(r.Body.String(), "returned") {
		t.Fatal(r.Body.String())
	}
	if r := hit(b, chatPath, strings.Replace(next, msg.Calls[0].ID, "invalid", 1), key); r.Code != 400 {
		t.Fatal("wrong id accepted")
	}
	stream := hit(b, chatPath, basicChat+fnList+`,"stream":true,"stream_options":{"include_usage":true}}`, key)
	for _, field := range []string{`"finish_reason":"tool_calls"`, `"name":"read_status"`, `"total_tokens":13`, "[DONE]"} {
		if !strings.Contains(stream.Body.String(), field) {
			t.Fatal(stream.Body.String())
		}
	}
}

func TestFunctionBoundaries(t *testing.T) {
	var in inputRequest
	if err := json.Unmarshal([]byte(basicChat+fnList+`,"tool_choice":{"type":"function","function":{"name":"read_status"}},"parallel_tool_calls":false}`), &in); err != nil {
		t.Fatal(err)
	}
	c, field := in.contract()
	if field != "" || c == nil || !c.Required || c.Parallel {
		t.Fatal("forced selection")
	}
	for _, output := range []string{
		`{"content":"ok","calls":[]}`,
		`{"content":"","calls":[{"name":"unknown","arguments":"{}"}]}`,
		`{"content":"","calls":[{"name":"read_status","arguments":"not-json"}]}`,
		`{"content":"","calls":[{"name":"read_status","arguments":"{}"},{"name":"read_status","arguments":"{}"}]}`,
	} {
		req := request{functions: c}
		if req.acceptDecision(output, func(event) bool { t.Fatal("invalid decision sent"); return false }) || len(req.calls) > 0 {
			t.Fatal("invalid tool selection")
		}
	}
	in.Choice = json.RawMessage(`"none"`)
	if contract, field := in.contract(); contract != nil || field != "" {
		t.Fatal("tool_choice none")
	}
}

func TestCompletionBudgetAndErrors(t *testing.T) {
	b := demo()
	key, _ := b.newKey("limits", false)
	b.run = func(_ context.Context, r *request, emit func(event) bool) ([]model, string) {
		emit(event{"delta": "one two three four"})
		return nil, ""
	}
	for _, ending := range []string{`,"max_tokens":1}`, `,"stream":true,"max_completion_tokens":1}`} {
		w := hit(b, chatPath, basicChat+ending, key)
		if !strings.Contains(w.Body.String(), `"finish_reason":"length"`) || !strings.Contains(w.Body.String(), `"content":"one"`) || strings.Contains(w.Body.String(), "two") {
			t.Fatal(w.Body.String())
		}
	}
	req := request{cap: 1, calls: []toolCall{{"call_ABC", "function", functionArgs{"read_status", "{}"}}}}
	if _, cut, err := req.capped(""); !cut || err != nil || len(req.calls) > 0 {
		t.Fatal("truncated tool")
	}
	for _, body := range []string{
		basicChat + `,"unknown_option":"private-value"}`,
		`{"model":"fixture","messages":[{"role":"tool","tool_call_id":"orphan","content":"private-value"}]}`,
	} {
		r := hit(b, chatPath, body, key)
		if r.Code != 400 || !strings.Contains(r.Body.String(), `"param":`) || strings.Contains(r.Body.String(), "private-value") {
			t.Fatal("bad error response")
		}
	}
	if r := hit(b, chatPath, strings.Repeat(" ", maxChatBytes+1), key); r.Code != 413 {
		t.Fatal("body limit")
	}
}
