package ui_test

import (
	"strings"
	"testing"
)

// rule returns the declarations of the first `sel {` block in the stylesheet.
func rule(t *testing.T, sheet, sel string) string {
	t.Helper()
	i := strings.Index(sheet, sel+" {")
	if i < 0 {
		t.Fatalf("ui.css has no %s rule", sel)
	}
	body := sheet[i+len(sel)+2:]
	return body[:strings.Index(body, "}")]
}

// The deck's buttons are the page's buttons (v0.11): .btn-sm.btn-ghost's
// radius, border, fill and face at .btn's height, the meaning in the text
// colour only. The look itself (equal to a .btn-sm.btn-ghost, word beside or
// under the icon) is driven in a browser by cmd/demo/check.mjs on /deck.
func TestDeckButtonsAreThePageButtons(t *testing.T) {
	c, j := css(t), js(t)
	btn := rule(t, c, ".ui-deck-btn")
	for _, want := range []string{
		"min-height: 44px;", "background: transparent;", "border: 1px solid var(--border);",
		"border-radius: var(--radius-sm);", "font-family: var(--font-body);", "font-size: 0.8rem;", "font-weight: 600;",
	} {
		if !strings.Contains(btn, want) {
			t.Errorf(".ui-deck-btn lacks %s", want)
		}
	}
	if strings.Contains(btn, "50%") {
		t.Error(".ui-deck-btn is a circle again")
	}
	// At rest the colour says which way; the border stays the neutral one.
	for _, sel := range []string{".ui-deck-btn.yes", ".ui-deck-btn.no"} {
		if r := rule(t, c, sel); strings.Contains(r, "border-color") {
			t.Errorf("%s has a coloured border at rest: %s", sel, r)
		}
	}
	for _, want := range []string{
		".ui-deck-tight .ui-deck-btn:has(> .ui-deck-label) { flex-direction: column;",
		".ui-deck-btn:disabled { opacity: 0.5; cursor: not-allowed;",
	} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	if !strings.Contains(j, "a.classList.toggle('ui-deck-tight'") {
		t.Error("ui.js does not mark a row whose words do not fit")
	}
}
