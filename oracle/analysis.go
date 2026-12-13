package main

import (
	"fmt"
	"math"
	"slices"
	"strings"
)

// The process log as the Canvas writes it (frontend/src/paint/log.ts). Every
// number is an integer.

const (
	logVersion      = 2
	rendererVersion = 1
)

type logHeader struct {
	Version  int64 `json:"version"`
	Renderer int64 `json:"renderer"`
	Width    int64 `json:"width"`
	Height   int64 `json:"height"`
}

type point struct {
	X        int64 `json:"x"`
	Y        int64 `json:"y"`
	T        int64 `json:"t"`
	Pressure int64 `json:"pressure"`
	TiltX    int64 `json:"tiltX"`
	TiltY    int64 `json:"tiltY"`
	Twist    int64 `json:"twist"`
}

// action holds the fields of every kind of action; the ones a kind doesn't
// have stay zero.
type action struct {
	Type        string  `json:"type"`
	T           int64   `json:"t"`
	PointerType string  `json:"pointerType"`
	Points      []point `json:"points"`
}

var actionTypes = map[string]bool{
	"stroke": true, "fill": true, "addLayer": true, "selectLayer": true,
	"moveLayer": true, "deleteLayer": true, "resume": true,
}

// end is when an action finished: a stroke at its last point, others at once.
func (a action) end() int64 {
	if a.Type == "stroke" && len(a.Points) > 0 {
		return a.T + a.Points[len(a.Points)-1].T
	}
	return a.T
}

// validateLog returns a description of the first thing in the log the Canvas
// couldn't have recorded, or "" if there is none.
func validateLog(h logHeader, actions []action) string {
	if h.Width < 1 || h.Height < 1 {
		return fmt.Sprintf("canvas size %dx%d is invalid", h.Width, h.Height)
	}
	var clock int64
	for i, a := range actions {
		if !actionTypes[a.Type] {
			return fmt.Sprintf("action %d has unknown type %q", i, a.Type)
		}
		if a.T < clock {
			return fmt.Sprintf("action %d starts before the previous one ended", i)
		}
		if a.Type == "stroke" {
			if len(a.Points) == 0 {
				return fmt.Sprintf("stroke %d has no points", i)
			}
			var last int64
			for j, p := range a.Points {
				switch {
				case p.T < last:
					return fmt.Sprintf("stroke %d: point %d goes back in time", i, j)
				case p.Pressure < 0 || p.Pressure > 1023:
					return fmt.Sprintf("stroke %d: point %d has pressure %d, outside 0..1023", i, j, p.Pressure)
				case p.TiltX < -90 || p.TiltX > 90 || p.TiltY < -90 || p.TiltY > 90 || p.Twist < 0 || p.Twist > 359:
					return fmt.Sprintf("stroke %d: point %d has tilt or twist out of range", i, j)
				}
				last = p.T
			}
		}
		clock = a.end()
	}
	return ""
}

// Thresholds of the rule-based analysis. Each rule looks for input that is
// more regular than a hand on real hardware produces.
const (
	minStrokes = 10  // fewer strokes than this is too little to judge
	minPoints  = 100 // likewise for points
	// Point timing: share of intervals equal to the most common one, and the
	// shortest such interval that counts (1000 Hz mice give a steady 1 ms).
	regularShare      = 0.99
	regularMinDeltaMs = 4
	// Pauses between strokes, and stroke durations: coefficient of variation
	// below which they count as uniform.
	uniformCV = 0.05
	// Pen strokes of at least this many points, of which this share has a
	// pressure that never changes.
	pressureMinPoints = 5
	constantShare     = 0.9
)

// analyse applies the rules to a valid log. No sign of generated input gives
// Pass, one gives Inconclusive, two or more give Fail.
func analyse(actions []action) (uint8, string) {
	var strokes []action
	points := 0
	for _, a := range actions {
		if a.Type == "stroke" {
			strokes = append(strokes, a)
			points += len(a.Points)
		}
	}
	if len(strokes) < minStrokes || points < minPoints {
		return verdictInconclusive, fmt.Sprintf(
			"too little drawing to judge: %d strokes, %d points (need %d and %d)",
			len(strokes), points, minStrokes, minPoints)
	}

	var signs []string
	if s := regularPointTiming(strokes); s != "" {
		signs = append(signs, s)
	}
	if s := uniformPauses(strokes); s != "" {
		signs = append(signs, s)
	}
	if s := uniformDurations(strokes); s != "" {
		signs = append(signs, s)
	}
	if s := constantPenPressure(strokes); s != "" {
		signs = append(signs, s)
	}

	minutes := float64(actions[len(actions)-1].end()) / 60_000
	summary := fmt.Sprintf("%d strokes, %d points over %.1f min", len(strokes), points, minutes)
	switch len(signs) {
	case 0:
		return verdictPass, summary + "; timing, pauses and pressure vary like hand input"
	case 1:
		return verdictInconclusive, summary + "; one sign of generated input: " + signs[0]
	default:
		return verdictFail, fmt.Sprintf("%s; %d signs of generated input: %s",
			summary, len(signs), strings.Join(signs, "; "))
	}
}

func regularPointTiming(strokes []action) string {
	counts := map[int64]int{}
	total := 0
	for _, s := range strokes {
		for j := 1; j < len(s.Points); j++ {
			counts[s.Points[j].T-s.Points[j-1].T]++
			total++
		}
	}
	if total < minPoints/2 {
		return ""
	}
	var mode int64
	for dt, n := range counts {
		if n > counts[mode] || (n == counts[mode] && dt < mode) {
			mode = dt
		}
	}
	share := float64(counts[mode]) / float64(total)
	if mode >= regularMinDeltaMs && share >= regularShare {
		return fmt.Sprintf("%.0f%% of points are exactly %d ms apart", share*100, mode)
	}
	return ""
}

func uniformPauses(strokes []action) string {
	var gaps []float64
	for i := 1; i < len(strokes); i++ {
		gaps = append(gaps, float64(strokes[i].T-strokes[i-1].end()))
	}
	if mean, cv := meanCV(gaps); cv < uniformCV {
		return fmt.Sprintf("pauses between strokes are all about %.0f ms", mean)
	}
	return ""
}

func uniformDurations(strokes []action) string {
	var durations []float64
	for _, s := range strokes {
		if len(s.Points) > 1 {
			durations = append(durations, float64(s.end()-s.T))
		}
	}
	if len(durations) < minStrokes {
		return ""
	}
	if mean, cv := meanCV(durations); cv < uniformCV {
		return fmt.Sprintf("strokes all last about %.0f ms", mean)
	}
	return ""
}

func constantPenPressure(strokes []action) string {
	pen, constant := 0, 0
	for _, s := range strokes {
		if s.PointerType != "pen" || len(s.Points) < pressureMinPoints {
			continue
		}
		pen++
		first := s.Points[0].Pressure
		if !slices.ContainsFunc(s.Points, func(p point) bool { return p.Pressure != first }) {
			constant++
		}
	}
	if pen >= pressureMinPoints && float64(constant) >= constantShare*float64(pen) {
		return fmt.Sprintf("pen pressure never changes within %d of %d pen strokes", constant, pen)
	}
	return ""
}

// meanCV returns the mean and the coefficient of variation (standard
// deviation over mean). With a zero mean the CV is reported as infinite, so
// all-zero values don't count as uniform.
func meanCV(v []float64) (float64, float64) {
	if len(v) == 0 {
		return 0, math.Inf(1)
	}
	var sum float64
	for _, x := range v {
		sum += x
	}
	mean := sum / float64(len(v))
	if mean <= 0 {
		return mean, math.Inf(1)
	}
	var sq float64
	for _, x := range v {
		sq += (x - mean) * (x - mean)
	}
	return mean, math.Sqrt(sq/float64(len(v))) / mean
}
