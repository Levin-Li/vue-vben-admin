package main

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

type functionSpec struct {
	Name        string         `json:"name"`
	Description string         `json:"description,omitempty"`
	Parameters  map[string]any `json:"parameters,omitempty"`
	Strict      bool           `json:"strict,omitempty"`
}
type toolSpec struct {
	Type     string       `json:"type"`
	Function functionSpec `json:"function"`
}
type functionArgs struct {
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}
type toolCall struct {
	ID       string       `json:"id"`
	Type     string       `json:"type"`
	Function functionArgs `json:"function"`
}
type functionContract struct {
	Tools    []functionSpec `json:"tools"`
	Required bool           `json:"required"`
	Parallel bool           `json:"parallel"`
}

var functionName = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")

func validArgs(f functionArgs) bool {
	var obj map[string]json.RawMessage
	return functionName.MatchString(f.Name) && json.Unmarshal([]byte(f.Arguments), &obj) == nil && obj != nil
}

// 保留客户端调用 ID 和结果，不把返回内容提升为系统指令。
func chatHistory(messages []inputMessage) ([]message, string) {
	if len(messages) == 0 || len(messages) > 4096 {
		return nil, "messages"
	}
	var history []message
	pending := map[string]bool{}
	for i, m := range messages {
		field := fmt.Sprintf("messages[%d]", i)
		role := map[string]string{"developer": "System", "system": "System", "user": "User", "assistant": "Assistant", "tool": "Tool"}[m.Role]
		if role == "" || m.Type != "" && m.Type != "message" {
			return nil, field + ".role"
		}
		if len(pending) > 0 && role != "Tool" {
			return nil, field + ".tool_call_id"
		}
		text, ok := decodeText(m.Content)
		if role == "Tool" {
			if !pending[m.CallID] {
				return nil, field + ".tool_call_id"
			}
			delete(pending, m.CallID)
			if !ok && string(m.Content) != `""` {
				return nil, field + ".content"
			}
		} else if m.CallID != "" {
			return nil, field + ".tool_call_id"
		}
		if len(m.Calls) > 0 {
			if role != "Assistant" {
				return nil, field + ".tool_calls"
			}
			for _, call := range m.Calls {
				if call.Type != "function" || call.ID == "" || pending[call.ID] || !validArgs(call.Function) {
					return nil, field + ".tool_calls"
				}
				pending[call.ID] = true
			}
			if !ok && len(m.Content) > 0 && string(m.Content) != "null" && string(m.Content) != `""` {
				return nil, field + ".content"
			}
		} else if !ok && role != "Tool" {
			return nil, field + ".content"
		}
		if len(m.Calls) > 0 || m.CallID != "" || m.Name != "" {
			raw, _ := json.Marshal(struct {
				Name    string     `json:"name,omitempty"`
				Content string     `json:"content"`
				Calls   []toolCall `json:"tool_calls,omitempty"`
				ID      string     `json:"tool_call_id,omitempty"`
			}{m.Name, text, m.Calls, m.CallID})
			text = string(raw)
		}
		history = append(history, message{role, text})
	}
	if len(pending) > 0 {
		return nil, "messages.tool_call_id"
	}
	return history, ""
}

func (in inputRequest) contract() (*functionContract, string) {
	contract := &functionContract{Parallel: in.Parallel == nil || *in.Parallel}
	if len(in.Tools) > 128 {
		return nil, "tools"
	}
	seen := map[string]bool{}
	for i, t := range in.Tools {
		f := t.Function
		path := fmt.Sprintf("tools[%d].function", i)
		if t.Type != "function" || !functionName.MatchString(f.Name) || seen[f.Name] {
			return nil, path + ".name"
		}
		if f.Strict {
			return nil, path + ".strict"
		}
		if kind, ok := f.Parameters["type"]; ok && kind != "object" {
			return nil, path + ".parameters"
		}
		seen[f.Name] = true
		contract.Tools = append(contract.Tools, f)
	}
	mode := "auto"
	if len(in.Choice) > 0 && string(in.Choice) != "null" {
		if json.Unmarshal(in.Choice, &mode) != nil {
			var choice struct {
				Type     string
				Function struct{ Name string }
			}
			if json.Unmarshal(in.Choice, &choice) != nil || choice.Type != "function" || !seen[choice.Function.Name] {
				return nil, "tool_choice"
			}
			for _, f := range contract.Tools {
				if f.Name == choice.Function.Name {
					contract.Tools = []functionSpec{f}
					break
				}
			}
			mode = "required"
		}
	}
	switch mode {
	case "none":
		return nil, ""
	case "required":
		if len(contract.Tools) == 0 {
			return nil, "tool_choice"
		}
		contract.Required = true
	case "auto":
	default:
		return nil, "tool_choice"
	}
	if len(contract.Tools) == 0 {
		return nil, ""
	}
	return contract, ""
}

// 输出结构仅允许选择本轮客户端提供的函数。没有本地函数执行器。
func (c *functionContract) schema() event {
	names := make([]string, 0, len(c.Tools))
	for _, f := range c.Tools {
		names = append(names, f.Name)
	}
	item := event{"type": "object", "additionalProperties": false, "required": []string{"name", "arguments"},
		"properties": event{"name": event{"type": "string", "enum": names}, "arguments": event{"type": "string"}}}
	return event{"type": "object", "additionalProperties": false, "required": []string{"content", "calls"},
		"properties": event{"content": event{"type": "string"}, "calls": event{"type": "array", "items": item}}}
}
func (r *request) acceptDecision(raw string, emit func(event) bool) bool {
	var out struct {
		Content string
		Calls   []functionArgs
	}
	if len(raw) > 96000 || json.Unmarshal([]byte(raw), &out) != nil || out.Calls == nil || len(out.Calls) > 128 {
		return false
	}
	if len(out.Calls) == 0 {
		return !r.functions.Required && out.Content != "" && emit(event{"delta": out.Content})
	}
	if len(out.Calls) > 1 && !r.functions.Parallel {
		return false
	}
	var calls []toolCall
	for _, args := range out.Calls {
		if !validArgs(args) || !slices.ContainsFunc(r.functions.Tools, func(f functionSpec) bool { return f.Name == args.Name }) {
			return false
		}
		calls = append(calls, toolCall{"call_" + strings.ToLower(rand.Text()), "function", args})
	}
	r.calls = calls
	return out.Content == "" || emit(event{"delta": out.Content})
}
