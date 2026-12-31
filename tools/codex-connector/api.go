package main

import (
	"crypto/rand"

	"encoding/json"
	"fmt"

	"net/http"
	"strings"
	"time"
)

func isModelPath(path string) bool {
	return path == "/v1/models" || strings.HasPrefix(path, "/v1/models/")
}

func apiMessage(code string) string {
	switch code {
	case "invalid_api_key", "revoked":
		return "请在连接助手中复制当前客户端的有效 API Key，使用 Authorization: Bearer <key>。"
	case "origin":
		return "兼容接口仅供不携带 Origin 或 Cookie 的客户端使用。管理网页请使用配对连接。"
	case "model_not_found":
		return "未找到该模型，请从 GET /v1/models 返回的 data[].id 选择。"
	case "models":
		return "请检查当前 Codex 账号的可用模型 ID 和推理强度。"
	case "login", "cli":
		return "请在运行连接助手的电脑上安装 Codex 并使用 ChatGPT 登录。"
	case "method":
		return "查询模型请用 GET，发送对话请用 POST。"
	case "unsupported_parameter":
		return "请检查 JSON 格式、请求大小和参数，仅支持文本对话参数。"
	case "text_only":
		return "请填写 model，并为 Chat Completions 提供文本 messages 或为 Responses 提供文本 input。"
	case "busy":
		return "连接助手队列已满，请稍后重试。"
	case "cancelled", "stopped":
		return "请求已取消或超时，请检查连接和授权。"
	default:
		return "Codex 请求失败，请检查登录状态、网络和 CLI 版本。"
	}
}

func isAPI(path string) bool {
	return isModelPath(path) || path == "/v1/chat/completions" || path == "/v1/responses"
}

type textPart struct{ Type, Text string }
type inputMessage struct {
	Calls   []toolCall `json:"tool_calls"`
	CallID  string     `json:"tool_call_id"`
	Name    string     `json:"name"`
	Role    string
	Content json.RawMessage
	Type    string
}
type inputRequest struct {
	chatOptions
	Model        string          `json:"model"`
	Stream       bool            `json:"stream"`
	Messages     []inputMessage  `json:"messages"`
	Input        json.RawMessage `json:"input"`
	Instructions string          `json:"instructions"`
	Effort       string          `json:"reasoning_effort"`
	Reasoning    *struct {
		Effort string `json:"effort"`
	} `json:"reasoning"`
	Store bool `json:"store"`
}

func decodeText(v json.RawMessage) (string, bool) {
	var s string
	if json.Unmarshal(v, &s) == nil {
		return s, s != ""
	}
	var parts []textPart
	if json.Unmarshal(v, &parts) != nil {
		return "", false
	}
	for _, p := range parts {
		if p.Type != "text" && p.Type != "input_text" && p.Type != "output_text" {
			return "", false
		}
		s += p.Text
	}
	return s, s != ""
}
func parseAPI(in inputRequest, resp bool) *request {
	if in.Store || in.Model == "" {
		return nil
	}
	out := &request{Model: in.Model, Effort: in.Effort}
	if resp {
		if len(in.Messages) > 0 || in.Effort != "" {
			return nil
		}
		if in.Reasoning != nil {
			out.Effort = in.Reasoning.Effort
		}
		if in.Instructions != "" {
			out.Messages = append(out.Messages, message{"System", in.Instructions})
		}
		var text string
		if json.Unmarshal(in.Input, &text) == nil && text != "" {
			out.Messages = append(out.Messages, message{"User", text})
			return out
		}
		if json.Unmarshal(in.Input, &in.Messages) != nil {
			return nil
		}
	} else if len(in.Input) > 0 || in.Instructions != "" || in.Reasoning != nil {
		return nil
	}
	if len(in.Messages) == 0 || len(in.Messages) > 80 {
		return nil
	}
	for _, m := range in.Messages {
		if m.Type != "" && m.Type != "message" {
			return nil
		}
		role := map[string]string{"user": "User", "system": "System", "assistant": "Assistant", "developer": "System"}[m.Role]
		text, valid := decodeText(m.Content)
		if role == "" || !valid {
			return nil
		}
		out.Messages = append(out.Messages, message{role, text})
	}
	return out
}

func (b *bridge) compatible(w http.ResponseWriter, r *http.Request, generation int) {
	w.Header().Set("Content-Type", "application/json")
	fail := func(status int, code string) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(event{"error": event{"type": "invalid_request_error", "message": apiMessage(code), "code": code}})
	}
	b.mu.Lock()
	identity := b.apiIdentity(r.Header.Get("Authorization"))
	b.mu.Unlock()
	if identity == "" || len(r.Header.Values("Authorization")) != 1 {
		fail(401, "invalid_api_key")
		return
	}
	// Native clients use Bearer authentication. Web origins require explicit pairing on the separate routes.
	if r.Header.Get("Origin") != "" || r.Header.Get("Cookie") != "" {
		fail(403, "origin")
		return
	}
	list := isModelPath(r.URL.Path)
	resp := r.URL.Path == "/v1/responses"
	if list && r.Method != "GET" || !list && r.Method != "POST" {
		fail(405, "method")
		return
	}
	var in inputRequest
	var chat *request
	if !list {
		var ok bool
		chat, ok = decodeRequest(w, r, resp, &in)
		if !ok {
			return
		}
	}
	b.mu.Lock()
	if b.generation != generation || b.apiIdentity(r.Header.Get("Authorization")) != identity {
		b.mu.Unlock()
		fail(401, "revoked")
		return
	}
	j := b.enqueue(r.Context(), identity)
	b.mu.Unlock()
	if j == nil {
		fail(429, "busy")
		return
	}
	defer b.finish(j)
	if !j.wait() {
		fail(503, "cancelled")
		return
	}
	ctx := j.ctx
	created := time.Now().Unix()
	raw := make([]byte, 16)
	rand.Read(raw)
	suffix := fmt.Sprintf("%x", raw)
	id := "chatcmpl-" + suffix
	if resp {
		id = "resp_" + suffix
	}
	itemID := "msg_" + suffix
	seq := 0
	started := false
	var answer strings.Builder
	send := func(name string, obj event) bool {
		if ctx.Err() != nil {
			return false
		}
		if name != "" {
			obj["type"] = name
			obj["sequence_number"] = seq
			seq++
			fmt.Fprintf(w, "event: %s\n", name)
		}
		data, _ := json.Marshal(obj)
		_, err := fmt.Fprintf(w, "data: %s\n\n", data)
		return err == nil && http.NewResponseController(w).Flush() == nil
	}
	part := func(text string) event { return event{"type": "output_text", "text": text, "annotations": []event{}} }
	item := func(status string) event {
		content := []event{}
		if status == "completed" {
			content = append(content, part(answer.String()))
		}
		return event{"type": "message", "id": itemID, "role": "assistant", "status": status, "content": content}
	}
	response := func(status string) event {
		output := []event{}
		if status == "completed" {
			output = append(output, item(status))
		}
		return event{"id": id, "object": "response", "model": in.Model, "status": status, "created_at": created, "output": output, "error": nil, "incomplete_details": nil, "parallel_tool_calls": false, "tools": []event{}, "tool_choice": "none", "store": false, "metadata": event{}}
	}
	chatResult := func(delta event, finish any) event {
		choice := event{"index": 0, "finish_reason": finish}
		kind := "chat.completion"
		if in.Stream {
			choice["delta"] = delta
			kind += ".chunk"
		} else {
			choice["message"] = delta
		}
		return event{"id": id, "object": kind, "model": in.Model, "created": created, "choices": []event{choice}}
	}
	emitText := func(text string) bool {
		if !in.Stream {
			return true
		}
		if !started {
			started = true
			w.Header().Set("Content-Type", "text/event-stream")
			w.Header().Set("X-Accel-Buffering", "no")
			if resp {
				if !send("response.created", event{"response": response("in_progress")}) ||
					!send("response.in_progress", event{"response": response("in_progress")}) ||
					!send("response.output_item.added", event{"output_index": 0, "item": item("in_progress")}) ||
					!send("response.content_part.added", event{"output_index": 0, "content_index": 0, "item_id": itemID, "part": part("")}) {
					return false
				}
			} else if !send("", chatResult(event{"role": "assistant", "content": ""}, nil)) {
				return false
			}
		}
		if resp {
			return send("response.output_text.delta", event{"output_index": 0, "content_index": 0, "item_id": itemID, "delta": text})
		}
		if text == "" {
			return true
		}
		return send("", chatResult(event{"content": text}, nil))
	}
	models, code := b.run(ctx, chat, func(e event) bool {
		text, _ := e["delta"].(string)
		answer.WriteString(text)
		if chat != nil && chat.cap > 0 {
			return true
		}
		return emitText(text)
	})
	finish := "stop"
	if chat != nil && code == "" && ctx.Err() == nil {
		if chat.cap > 0 {
			text, cut, err := chat.capped(answer.String())
			if err != nil {
				fail(502, "limit")
				return
			}
			if cut {
				finish = "length"
			}
			answer.Reset()
			answer.WriteString(text)
			if !emitText(text) {
				return
			}
		}
		if len(chat.calls) > 0 {
			finish = "tool_calls"
			if !started && !emitText("") {
				return
			}
		}
	}
	if ctx.Err() != nil {
		if !started {
			fail(503, "cancelled")
		}
		return
	}
	if code != "" {
		if started {
			if resp {
				send("error", event{"message": apiMessage(code), "code": code})
			} else {
				send("", event{"error": event{"message": apiMessage(code), "code": code}})
			}
		} else if code == "models" {
			fail(400, code)
		} else {
			fail(502, code)
		}
		return
	}
	if list {
		id, detail := strings.CutPrefix(r.URL.Path, "/v1/models/")
		data := []event{}
		for _, m := range models {
			item := event{"id": m.ID, "object": "model", "owned_by": "openai", "created": 0}
			if detail && m.ID == id && !strings.Contains(id, "/") {
				_ = json.NewEncoder(w).Encode(item)
				return
			}
			data = append(data, item)
		}
		if detail && id != "" {
			fail(404, "model_not_found")
			return
		}
		_ = json.NewEncoder(w).Encode(event{"object": "list", "data": data})
		return
	}
	if !in.Stream {
		if resp {
			_ = json.NewEncoder(w).Encode(response("completed"))
		} else {
			msg := event{"role": "assistant", "content": answer.String()}
			if len(chat.calls) > 0 {
				msg["tool_calls"] = chat.calls
				if answer.Len() == 0 {
					msg["content"] = nil
				}
			}
			result := chatResult(msg, finish)
			if chat.usage != nil {
				result["usage"] = chat.usage.usage()
			}
			_ = json.NewEncoder(w).Encode(result)
		}
		return
	}
	if resp {
		send("response.output_text.done", event{"output_index": 0, "content_index": 0, "item_id": itemID, "text": answer.String()})
		send("response.content_part.done", event{"output_index": 0, "content_index": 0, "item_id": itemID, "part": part(answer.String())})
		send("response.output_item.done", event{"output_index": 0, "item": item("completed")})
		send("response.completed", event{"response": response("completed")})
	} else {
		for index, call := range chat.calls {
			delta := event{"index": index, "id": call.ID, "type": "function", "function": call.Function}
			if !send("", chatResult(event{"tool_calls": []event{delta}}, nil)) {
				return
			}
		}
		if !send("", chatResult(event{}, finish)) {
			return
		}
		if in.StreamOptions != nil && in.StreamOptions.IncludeUsage && chat.usage != nil {
			usage := chatResult(nil, nil)
			usage["choices"] = []event{}
			usage["usage"] = chat.usage.usage()
			if !send("", usage) {
				return
			}
		}
		fmt.Fprint(w, "data: [DONE]\n\n")
	}
}
