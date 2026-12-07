package ui_test

import (
	"os"
	"strings"
	"testing"
)

// The snooze picker. Its presets for a week of wall clocks (Later today before
// 17:00, Later this week on Mon and Tue, This weekend Mon to Fri, across a
// year end and a DST night), the popover and the phone sheet, a pick, its Undo,
// Pick date & time and the deck's keys and quick swipe are driven in a browser
// by cmd/demo/check.mjs on /snooze; these keep the rules from going.
func TestSnoozePicker(t *testing.T) {
	c, j := css(t), js(t)
	for _, want := range []string{
		`input[type="number"], input[type="text"], input[type="date"], input[type="time"],`, // the time field looks like the others
		`.ui-snooze {`, `.ui-snooze::backdrop { background: transparent; }`, // a popover: no dimmed page
		`.ui-snooze-opt {`, `.ui-snooze-when { margin-left: auto;`, // the time on the right
		`.ui-snooze.ui-snooze-sheet {`, `inset: auto 0 0 0; width: 100%;`, // a bottom sheet on a phone
		`.ui-snooze.ui-snooze-sheet::backdrop { background: rgba(5, 5, 10, 0.6); }`,
	} {
		if !strings.Contains(c, want) {
			t.Errorf("ui.css lacks %s", want)
		}
	}
	for _, want := range []string{
		"snz_title: ['Snooze until…', 'Posponer hasta…']",
		"snz_today: ['Later today',", "snz_tomorrow: ['Tomorrow',", "snz_week: ['Later this week',",
		"snz_weekend: ['This weekend',", "snz_next: ['Next week',", "snz_pick: ['Pick date & time',",
		"var SNZ_MORNING = 8, SNZ_EVENING = 18, SNZ_LATE = 17;",
		"if (now.getUTCHours() < SNZ_LATE) add('today', 0, SNZ_EVENING);",
		"if (wd < 2) add('week', 3 - wd, SNZ_MORNING);",
		"if (wd < 5) add('weekend', 5 - wd, SNZ_MORNING);",
		"add('next', 7 - wd, SNZ_MORNING);",
		"timeZone: tz, hourCycle: 'h23'",          // the zone's wall clock, 24 h
		"closest('[data-ui-now]')",                // a server's now wins over the device's clock
		"decide(url, {until: until})",             // {"until": "YYYY-MM-DDTHH:MM"}, a 409 confirm asked
		"window.matchMedia('(max-width: 640px)')", // a sheet on a phone
		"if (/^[1-9]$/.test(k)) {",                // digits pick the presets
		"fill(undoTpl, id)",                       // the toast's Undo posts data-ui-undo
		"snzFire(trigger, 'ui:snoozed', detail);", "snzFire(trigger, 'ui:unsnoozed', detail);",
		"openSnooze(b, function (until) { act(b, dirOf(b), {until: until}); });", // the deck's button opens it for the top card
		"var quick = btn.getAttribute('data-ui-snooze-swipe')",                   // a swipe is the quick time
		"undo(entry);", // a snooze toast's Undo is that card's, whatever came after
		"api.snoozePresets = ",
	} {
		if !strings.Contains(j, want) {
			t.Errorf("ui.js lacks %s", want)
		}
	}
	readme, err := os.ReadFile("README.md")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"### Snooze picker", "data-ui-snooze=", "data-ui-snooze-swipe", "data-ui-tz", "data-ui-now", "ui:snoozed"} {
		if !strings.Contains(string(readme), want) {
			t.Errorf("README lacks %s", want)
		}
	}
}
