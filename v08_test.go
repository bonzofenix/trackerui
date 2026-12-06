package ui_test

import (
	"strings"
	"testing"
)

// The deck takes a <video> as its card's media, with a caption under it.
// The behaviour (only the top card plays, {"undo": false}) is driven in a
// browser by cmd/demo/check.mjs on /clips; these keep the rules from going.
func TestDeckClips(t *testing.T) {
	c, j := css(t), js(t)
	for _, want := range []string{
		`.ui-deck-card > img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }`, // v0.7 decks unchanged
		`.ui-deck-card > video { display: block; width: 100%; height: 100%; object-fit: contain;`,
		`.ui-deck-card:has(> .ui-deck-caption) > :is(img, video) { flex: 1 1 0; min-height: 0; height: auto; }`,
		`.ui-deck-caption {`, `.ui-deck-title {`, `.ui-deck-sub {`, `.ui-deck-tags {`,
	} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	for _, want := range []string{
		"function clips(list)", "clips(list);", // draw keeps the clips in step
		"v.preload = 'auto'", "v.pause()", "!reduceMotion",
		"entry.undo = typeof j.undo === 'string' && j.undo ? j.undo : false;",
		"if (entry.undo === false) return;",
		"if (entry.undo === null) {", // a deck action without data-ui-undo still says it cannot be undone
	} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
}
