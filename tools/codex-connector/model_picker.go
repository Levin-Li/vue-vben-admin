package main

// 控件只在桌面事件线程更新。后台读取与外部请求共用并发和取消机制。
type modelResult struct {
	models []model
	code   string
}

func (b *bridge) desktopModels() <-chan modelResult {
	result := make(chan modelResult, 1)
	b.mu.Lock()
	j := b.enqueue(b.root, "desktop:models")
	b.mu.Unlock()
	if j == nil {
		result <- modelResult{code: "busy"}
		return result
	}
	go func() {
		defer b.finish(j)
		if !j.wait() {
			result <- modelResult{code: "cancelled"}
			return
		}
		models, code := b.run(j.ctx, nil, func(event) bool { return true })
		result <- modelResult{models, code}
	}()
	return result
}

type modelPicker struct {
	ids     []string
	pending <-chan modelResult
}

func (p *modelPicker) refresh(b *bridge) {
	if p.pending != nil {
		return
	}
	p.pending = b.desktopModels()
	enable(refreshModels, false)
	enable(copyModel, false)
	enable(modelListID, false)
	clearChoices(modelListID)
	addChoice(modelListID, "正在读取 Codex 模型…")
	choose(modelListID, 0)
}

func (p *modelPicker) update() {
	select {
	case result := <-p.pending:
		p.pending = nil
		enable(refreshModels, true)
		clearChoices(modelListID)
		p.ids = nil
		if result.code != "" || len(result.models) == 0 {
			text := "读取失败，请检查 Codex 登录后刷新"
			if result.code == "busy" {
				text = "队列已满，请稍后刷新"
			}
			addChoice(modelListID, text)
			choose(modelListID, 0)
			return
		}
		index := 0
		for _, m := range result.models {
			if m.Default {
				index = len(p.ids)
			}
			p.ids = append(p.ids, m.ID)
			addChoice(modelListID, m.ID)
		}
		choose(modelListID, index)
		enable(modelListID, true)
		enable(copyModel, true)
	default:
	}
}
