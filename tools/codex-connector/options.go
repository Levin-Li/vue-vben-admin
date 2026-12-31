package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/tiktoken-go/tokenizer"
)

type tokenStats struct{ InputTokens, OutputTokens, TotalTokens, CachedInputTokens, ReasoningOutputTokens int }

func (t *tokenStats) usage() event {
	return event{"prompt_tokens": t.InputTokens, "completion_tokens": t.OutputTokens, "total_tokens": t.TotalTokens,
		"prompt_tokens_details": event{"cached_tokens": t.CachedInputTokens}, "completion_tokens_details": event{"reasoning_tokens": t.ReasoningOutputTokens}}
}

type chatOptions struct {
	StreamOptions *struct {
		IncludeUsage bool `json:"include_usage"`
	} `json:"stream_options"`
	Temperature   *float64        `json:"temperature"`
	TopP          *float64        `json:"top_p"`
	MaxTokens     *int            `json:"max_tokens"`
	MaxCompletion *int            `json:"max_completion_tokens"`
	N             *int            `json:"n"`
	Tools         []toolSpec      `json:"tools"`
	Choice        json.RawMessage `json:"tool_choice"`
	Parallel      *bool           `json:"parallel_tool_calls"`
}

func (o chatOptions) validate(stream bool) string {
	switch {
	case o.StreamOptions != nil && !stream:
		return "stream_options"
	case o.N != nil && *o.N != 1:
		return "n"
	case o.Temperature != nil && (*o.Temperature < 0 || *o.Temperature > 2):
		return "temperature"
	case o.TopP != nil && (*o.TopP < 0 || *o.TopP > 1):
		return "top_p"
	case o.MaxTokens != nil && (o.MaxCompletion != nil || *o.MaxTokens < 1):
		return "max_tokens"
	case o.MaxCompletion != nil && *o.MaxCompletion < 1:
		return "max_completion_tokens"
	}
	return ""
}

const maxChatBytes = 8 << 20

var fieldName = regexp.MustCompile("^[a-zA-Z0-9_.-]{1,96}$")

func decodeRequest(w http.ResponseWriter, r *http.Request, resp bool, in *inputRequest) (*request, bool) {
	reject := func(status int, code, param, reason string) (*request, bool) {
		w.WriteHeader(status)
		if param != "" {
			reason = param + "：" + reason
		}
		_ = json.NewEncoder(w).Encode(event{"error": event{"type": "invalid_request_error", "code": code, "param": param, "message": reason}})
		return nil, false
	}
	bad := func(param string) (*request, bool) {
		return reject(400, "unsupported_parameter", param, "参数无效或当前协议不支持。")
	}
	limit := int64(maxChatBytes)
	if resp {
		limit = 180000
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	dec.DisallowUnknownFields()
	err := dec.Decode(in)
	if err == nil {
		if end := dec.Decode(new(any)); end != io.EOF {
			if end == nil {
				return bad("body")
			}
			err = end
		}
	}
	if err != nil {
		var size *http.MaxBytesError
		var typ *json.UnmarshalTypeError
		switch {
		case errors.As(err, &size):
			return reject(413, "request_too_large", "body", fmt.Sprintf("请求超过 %d 字节，请压缩对话。", limit))
		case errors.As(err, &typ):
			return bad(typ.Field)
		case strings.HasPrefix(err.Error(), "json: unknown field "):
			name := strings.TrimPrefix(err.Error(), "json: unknown field ")
			name = strings.Trim(name, "\"")
			if !fieldName.MatchString(name) {
				name = "body"
			}
			return bad(name)
		}
		return reject(400, "invalid_json", "body", "需要一个合法的 JSON 对象。")
	}
	if in.Model == "" {
		return bad("model")
	}
	if in.Store {
		return bad("store")
	}
	if resp {
		if in.StreamOptions != nil || in.Temperature != nil || in.TopP != nil || in.MaxTokens != nil || in.MaxCompletion != nil || in.N != nil || in.Tools != nil || in.Choice != nil || in.Parallel != nil {
			return bad("responses")
		}
		chat := parseAPI(*in, true)
		if chat == nil {
			return bad("input")
		}
		return chat, true
	}
	if in.Input != nil {
		return bad("input")
	}
	if in.Instructions != "" {
		return bad("instructions")
	}
	if in.Reasoning != nil {
		return bad("reasoning")
	}
	if field := in.validate(in.Stream); field != "" {
		return bad(field)
	}
	messages, field := chatHistory(in.Messages)
	if field != "" {
		return bad(field)
	}
	contract, field := in.contract()
	if field != "" {
		return bad(field)
	}
	chat := &request{Model: in.Model, Effort: in.Effort, Messages: messages, functions: contract}
	if in.MaxTokens != nil {
		chat.cap = *in.MaxTokens
	}
	if in.MaxCompletion != nil {
		chat.cap = *in.MaxCompletion
	}
	if chat.cap > 0 {
		w.Header().Set("X-Levin-Output-Limit", "visible-o200k")
	}
	if in.Temperature != nil || in.TopP != nil {
		// Codex 没有直接采样参数，按显式偏好提示模型并提示调用方这一差异。
		w.Header().Set("X-Levin-Sampling", "prompt-hint")
		if in.Temperature != nil {
			chat.hints += fmt.Sprintf(" Requested temperature: %g (0 precise, 2 creative).", *in.Temperature)
		}
		if in.TopP != nil {
			chat.hints += fmt.Sprintf(" Requested top_p: %g (lower values favor predictable wording).", *in.TopP)
		}
	}
	return chat, true
}

// 限制返回给客户端的可见内容，绝不发送被截断的函数参数。
func (r *request) capped(text string) (string, bool, error) {
	if r.cap == 0 {
		return text, false, nil
	}
	codec, err := tokenizer.Get(tokenizer.O200kBase)
	if err != nil {
		return "", false, err
	}
	all := text
	if len(r.calls) > 0 {
		raw, _ := json.Marshal(r.calls)
		all += string(raw)
	}
	ids, _, err := codec.Encode(all)
	if err != nil || len(ids) <= r.cap {
		return text, false, err
	}
	r.calls = nil
	if len(all) != len(text) {
		return "", true, nil
	}
	for n := r.cap; n > 0; n-- {
		part, err := codec.Decode(ids[:n])
		if err != nil {
			return "", false, err
		}
		if utf8.ValidString(part) {
			return part, true, nil
		}
	}
	return "", true, nil
}
