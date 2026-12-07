package ui_test

import (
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
