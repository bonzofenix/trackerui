package ui

import (
	"fmt"
	"html"
	"html/template"
	"math"
	"strconv"
	"strings"
)

// Bar is a progress bar: value out of max, as the fill's width. tone is ""
// (the accent), "ok", "warn", "danger" or "idle"; anything else is the accent.
// It reads as a progressbar to a screen reader, and sizes itself: .ui-bar is
// a block as wide as its parent and 8px tall (.ui-bar-lg: 12px).
//
//	{{bar .Done .Total "ok"}}
func Bar(value, max float64, tone string) template.HTML {
	return BarSegments(max, Segment{Value: value, Tone: tone})
}

// A Segment is one stretch of a segmented bar: a day's meals, a print's phases.
type Segment struct {
	Value float64
	Tone  string // as Bar's tone
	Title string // the tooltip, "Proteína 32 g"
}

// BarSegments draws segments side by side out of max (their sum, when max is
// zero or smaller than it). The first segment's value is the bar's
// aria-valuenow.
func BarSegments(max float64, segs ...Segment) template.HTML {
	sum := 0.0
	for _, s := range segs {
		sum += math.Max(0, s.Value)
	}
	if max <= 0 || sum > max && len(segs) > 1 {
		max = sum
	}
	now := 0.0
	if len(segs) > 0 {
		now = segs[0].Value
	}
	var b strings.Builder
	fmt.Fprintf(&b, `<div class="ui-bar" role="progressbar" aria-valuemin="0" aria-valuemax="%s" aria-valuenow="%s">`, num(max), num(now))
	for _, s := range segs {
		w := 0.0
		if max > 0 {
			w = math.Min(100, math.Max(0, s.Value/max*100))
		}
		b.WriteString(`<i`)
		switch s.Tone {
		case "ok", "warn", "danger", "idle":
			fmt.Fprintf(&b, ` class="%s"`, s.Tone)
		}
		if s.Title != "" {
			fmt.Fprintf(&b, ` title="%s"`, html.EscapeString(s.Title))
		}
		fmt.Fprintf(&b, ` style="width:%.1f%%"></i>`, w)
	}
	b.WriteString(`</div>`)
	return template.HTML(b.String())
}

// Sparkline is a bare line of the values, 120x32, in the first chart colour,
// with a dot on the last value. A gap (NaN or Inf) breaks the line; a run of
// one value is a dot. No finite value is the empty string.
//
//	<span class="v">{{.Weight}}</span> {{sparkline .Weights}}
func Sparkline(vals []float64) template.HTML {
	const w, h, pad = 120.0, 32.0, 3.0
	lo, hi := math.Inf(1), math.Inf(-1)
	for _, v := range vals {
		if !math.IsNaN(v) && !math.IsInf(v, 0) {
			lo, hi = math.Min(lo, v), math.Max(hi, v)
		}
	}
	if math.IsInf(lo, 0) {
		return ""
	}
	if hi <= lo {
		hi = lo + 1
	}
	pw, ph := w-2*pad, h-2*pad
	y := func(v float64) float64 { return pad + ph - (v-lo)/(hi-lo)*ph }
	x := func(i int) float64 {
		if len(vals) <= 1 {
			return pad + pw/2
		}
		return pad + pw*float64(i)/float64(len(vals)-1)
	}

	var b strings.Builder
	b.WriteString(`<svg class="ui-chart ui-spark" viewBox="0 0 120 32" aria-hidden="true" focusable="false"><g class="ui-c1">`)
	var seg []string // "x,y" of the run being drawn
	flush := func() {
		switch len(seg) {
		case 0:
			return
		case 1:
			p := strings.Split(seg[0], ",")
			fmt.Fprintf(&b, `<circle class="ui-chart-dot" cx="%s" cy="%s" r="2"/>`, p[0], p[1])
		default:
			fmt.Fprintf(&b, `<polyline class="ui-chart-line" points="%s"/>`, strings.Join(seg, " "))
		}
		seg = nil
	}
	lastI := -1
	for i, v := range vals {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			flush()
			continue
		}
		seg = append(seg, fmt.Sprintf("%.1f,%.1f", x(i), y(v)))
		lastI = i
	}
	flush()
	fmt.Fprintf(&b, `<circle class="ui-chart-dot" cx="%.1f" cy="%.1f" r="2.2"/>`, x(lastI), y(vals[lastI]))
	b.WriteString(`</g></svg>`)
	return template.HTML(b.String())
}

// num writes a number short: no trailing zero, no decimals above 100.
func num(v float64) string {
	if math.Abs(v) >= 100 {
		return strconv.FormatFloat(math.Round(v), 'f', 0, 64)
	}
	s := strconv.FormatFloat(math.Round(v*10)/10, 'f', 1, 64)
	return strings.TrimSuffix(s, ".0")
}
