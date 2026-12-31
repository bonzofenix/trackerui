package ui_test

import (
	"strings"
	"testing"
)

// v0.14: the version footer's look. Its text and link come from the binary's
// vcs build info (version_test.go).
func TestFooterCSSKeepsOutOfTheWay(t *testing.T) {
	r := rule(t, css(t), ".ui-version")
	for _, want := range []string{"position: fixed;", "right: 8px;", "bottom: 6px;", "pointer-events: none;"} {
		if !strings.Contains(r, want) {
			t.Errorf(".ui-version lacks %s", want)
		}
	}
}
