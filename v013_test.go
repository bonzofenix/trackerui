package ui_test

import (
	"regexp"
	"strings"
	"testing"
)

// v0.13: the unread dot. A .ui-dot is an 8px violet circle; a .ui-unread row
// has a bold title. The look in a browser is checked by cmd/demo/check.mjs on /.
func TestUnreadDot(t *testing.T) {
	c := css(t)
	dot := rule(t, c, ".ui-dot")
	for _, want := range []string{"width: 8px;", "height: 8px;", "border-radius: 50%;", "background: var(--violet-bright);", "flex: none;"} {
		if !strings.Contains(dot, want) {
			t.Errorf(".ui-dot lacks %s", want)
		}
	}
	if r := rule(t, c, ".ui-item.ui-unread .ui-item-title"); !strings.Contains(r, "font-weight: 700;") {
		t.Errorf("an unread row's title is not bold: %s", r)
	}
}

// v0.13.1: the deck stage is the one flexible region of a page one viewport
// tall, not a height guessed from `100dvh - Npx` (which pushed the buttons
// below the fold when a banner appeared above them). The look at 390x844,
// 375x667 and 393x852 with a banner is checked by cmd/demo/check.mjs.
func TestNoGuessedViewportHeights(t *testing.T) {
	c := css(t)
	guess := regexp.MustCompile(`(?:max-|min-)?height:[^;{}]*calc\([^;{}]*\b100[sld]?vh\s*-\s*[^;{}]*\)`)
	// The popover's `max-height: calc(100dvh - 16px)` is a margin, not a guess
	// at what else is on the page, and it scrolls (overflow: auto): allowed.
	c = strings.ReplaceAll(c, "max-height: calc(100dvh - 16px)", "")
	if m := guess.FindString(c); m != "" {
		t.Errorf("ui.css sizes a height by guessed viewport math: %s", m)
	}
	stage := rule(t, c, ".ui-deck-stage")
	for _, want := range []string{"flex: 1 1 0;", "min-height: 280px;", "max-height: 640px;"} {
		if !strings.Contains(stage, want) {
			t.Errorf(".ui-deck-stage lacks %s", want)
		}
	}
	if strings.Contains(stage, "\n  height:") {
		t.Error(".ui-deck-stage has a fixed height")
	}
	for _, want := range []string{"body:has(.ui-deck-stage) { height: 100vh; height: 100dvh; min-height: 0; display: flex;", ".ui-deck > * { flex: none; }"} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
}
