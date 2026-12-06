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

// Series is one line (or one set of bars) of a Chart.
type Series struct {
	Name   string
	Values []float64 // NaN is a gap: the line breaks there
	Tone   int       // 1..6, the --chart-N colour; 0 takes the series' place (1 for the first)
}

// Chart is a small server-drawn SVG chart in the --chart-* tokens: a line, an
// area or bars over evenly spaced points. It scales to its container's width
// (a viewBox) with a hairline grid, so it needs no script and no library; a
// page that wants hover values wires them itself. Render it with
//
//	{{.Chart.SVG}}
//
// Zero fields are fine: 320x120, a line, the data's own range.
type Chart struct {
	Series []Series
	// Labels are the x labels, one per point; about five of them are drawn.
	Labels []string
	Width  int // the viewBox's width; 320
	Height int // and height; 120 (a Bare chart: 32)
	Kind   string
	// Unit follows the numbers on the y axis ("%", " g").
	Unit string
	// Min and Max pin the y range (a moisture 0..100); nil takes the data's.
	Min, Max *float64
	// Threshold draws a dashed line at that value (a limit); nil none.
	Threshold *float64
	// Bare draws no axes, grid or labels: a sparkline beside a number. The last
	// point gets a dot.
	Bare bool
	// Label is the chart's accessible name; empty and unnamed is decorative.
	Label string
}

// Sparkline is a Bare line of the values, 120x32, in the first chart colour.
//
//	<span class="v">{{.Weight}}</span> {{sparkline .Weights}}
func Sparkline(vals []float64) template.HTML {
	return Chart{Series: []Series{{Values: vals}}, Bare: true}.SVG()
}

// SVG draws the chart. A chart with no finite value is the empty string.
func (c Chart) SVG() template.HTML {
	w, h := c.Width, c.Height
	if w <= 0 {
		w = 320
		if c.Bare {
			w = 120
		}
	}
	if h <= 0 {
		h = 120
		if c.Bare {
			h = 32
		}
	}
	lo, hi, n := math.Inf(1), math.Inf(-1), 0
	for _, s := range c.Series {
		if len(s.Values) > n {
			n = len(s.Values)
		}
		for _, v := range s.Values {
			if !math.IsNaN(v) && !math.IsInf(v, 0) {
				lo, hi = math.Min(lo, v), math.Max(hi, v)
			}
		}
	}
	if math.IsInf(lo, 0) {
		return ""
	}
	kind := c.Kind
	if kind != "area" && kind != "bars" {
		kind = "line"
	}
	if c.Threshold != nil {
		lo, hi = math.Min(lo, *c.Threshold), math.Max(hi, *c.Threshold)
	}
	if kind == "bars" {
		lo, hi = math.Min(lo, 0), math.Max(hi, 0)
	}
	if c.Min != nil {
		lo = *c.Min
	}
	if c.Max != nil {
		hi = *c.Max
	}
	if hi <= lo {
		hi = lo + 1
	}

	// The plot area inside the viewBox.
	left, right, top, bottom := 36.0, 8.0, 8.0, 20.0
	if c.Bare {
		left, right, top, bottom = 3, 3, 3, 3
	} else if len(c.Labels) == 0 {
		bottom = 8
	}
	pw, ph := float64(w)-left-right, float64(h)-top-bottom
	y := func(v float64) float64 { return top + ph - (v-lo)/(hi-lo)*ph }
	x := func(i int) float64 {
		if kind == "bars" {
			return left + pw*(float64(i)+0.5)/float64(max(n, 1))
		}
		if n <= 1 {
			return left + pw/2
		}
		return left + pw*float64(i)/float64(n-1)
	}

	var b strings.Builder
	fmt.Fprintf(&b, `<svg class="ui-chart%s" viewBox="0 0 %d %d"`, map[bool]string{true: " ui-spark"}[c.Bare], w, h)
	if lbl := c.accessibleName(); lbl != "" {
		fmt.Fprintf(&b, ` role="img" aria-label="%s"`, html.EscapeString(lbl))
	} else {
		b.WriteString(` aria-hidden="true"`)
	}
	b.WriteString(` focusable="false">`)

	if !c.Bare {
		for _, v := range []float64{lo, (lo + hi) / 2, hi} {
			fmt.Fprintf(&b, `<line class="ui-chart-grid" x1="%.1f" x2="%.1f" y1="%.1f" y2="%.1f"/>`, left, left+pw, y(v), y(v))
			fmt.Fprintf(&b, `<text class="ui-chart-axis" x="%.1f" y="%.1f" text-anchor="end">%s</text>`, left-5, y(v)+3.5, html.EscapeString(num(v)+c.Unit))
		}
		for _, i := range tickIndexes(len(c.Labels), 5) {
			anchor := "middle"
			if i == 0 && kind != "bars" {
				anchor = "start"
			} else if i == len(c.Labels)-1 && kind != "bars" {
				anchor = "end"
			}
			fmt.Fprintf(&b, `<text class="ui-chart-axis" x="%.1f" y="%.1f" text-anchor="%s">%s</text>`, x(i), float64(h)-5, anchor, html.EscapeString(c.Labels[i]))
		}
	}
	if c.Threshold != nil {
		fmt.Fprintf(&b, `<line class="ui-chart-threshold" x1="%.1f" x2="%.1f" y1="%.1f" y2="%.1f"/>`, left, left+pw, y(*c.Threshold), y(*c.Threshold))
	}

	for si, s := range c.Series {
		tone := s.Tone
		if tone < 1 || tone > 6 {
			tone = si%6 + 1
		}
		fmt.Fprintf(&b, `<g class="ui-c%d">`, tone)
		if kind == "bars" {
			// Bars of several series sit side by side in their slot.
			slot := pw / float64(max(n, 1))
			bw := math.Max(1, slot*0.7/float64(len(c.Series)))
			for i, v := range s.Values {
				if math.IsNaN(v) {
					continue
				}
				bx := x(i) - bw*float64(len(c.Series))/2 + bw*float64(si)
				y0, y1 := y(0), y(v)
				fmt.Fprintf(&b, `<rect class="ui-chart-bar" x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="1"/>`, bx, math.Min(y0, y1), bw, math.Max(0.5, math.Abs(y0-y1)))
			}
			b.WriteString(`</g>`)
			continue
		}
		var seg []string // "x,y" of the run being drawn
		flush := func() {
			if len(seg) == 0 {
				return
			}
			pts := strings.Join(seg, " ")
			if kind == "area" && len(seg) > 1 {
				first, last := strings.Split(seg[0], ",")[0], strings.Split(seg[len(seg)-1], ",")[0]
				base := fmt.Sprintf("%.1f", y(math.Max(lo, math.Min(hi, 0))))
				if lo > 0 {
					base = fmt.Sprintf("%.1f", y(lo))
				}
				fmt.Fprintf(&b, `<polygon class="ui-chart-area" points="%s %s,%s %s,%s"/>`, pts, last, base, first, base)
			}
			if len(seg) == 1 {
				p := strings.Split(seg[0], ",")
				fmt.Fprintf(&b, `<circle class="ui-chart-dot" cx="%s" cy="%s" r="2"/>`, p[0], p[1])
			} else {
				fmt.Fprintf(&b, `<polyline class="ui-chart-line" points="%s"/>`, pts)
			}
			seg = nil
		}
		lastI := -1
		for i, v := range s.Values {
			if math.IsNaN(v) || math.IsInf(v, 0) {
				flush()
				continue
			}
			seg = append(seg, fmt.Sprintf("%.1f,%.1f", x(i), y(v)))
			lastI = i
		}
		flush()
		if c.Bare && lastI >= 0 {
			fmt.Fprintf(&b, `<circle class="ui-chart-dot" cx="%.1f" cy="%.1f" r="2.2"/>`, x(lastI), y(s.Values[lastI]))
		}
		b.WriteString(`</g>`)
	}
	b.WriteString(`</svg>`)
	return template.HTML(b.String())
}

func (c Chart) accessibleName() string {
	if c.Label != "" {
		return c.Label
	}
	var names []string
	for _, s := range c.Series {
		if s.Name != "" {
			names = append(names, s.Name)
		}
	}
	return strings.Join(names, ", ")
}

// tickIndexes picks at most k of n label positions, always the first and the last.
func tickIndexes(n, k int) []int {
	switch {
	case n <= 0:
		return nil
	case n <= k:
		out := make([]int, n)
		for i := range out {
			out[i] = i
		}
		return out
	}
	out := make([]int, 0, k)
	for j := 0; j < k; j++ {
		out = append(out, int(math.Round(float64(j)*float64(n-1)/float64(k-1))))
	}
	return out
}

// num writes a number short: no trailing zero, no decimals above 100.
func num(v float64) string {
	if math.Abs(v) >= 100 {
		return strconv.FormatFloat(math.Round(v), 'f', 0, 64)
	}
	s := strconv.FormatFloat(math.Round(v*10)/10, 'f', 1, 64)
	return strings.TrimSuffix(s, ".0")
}
