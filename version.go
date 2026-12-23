package ui

import (
	"encoding/json"
	"net/http"
	"runtime/debug"
	"strings"
)

// VersionPath is where apps mount VersionHandler.
const VersionPath = "/version"

// Version is the build the running binary was made from, read from the
// vcs.* settings Go stamps when an app is built with `go build` inside a git
// checkout (no -ldflags). It describes the main module, i.e. the app, never
// trackerui itself.
type Version struct {
	SHA     string // full commit hash; empty when the binary was not built from a checkout
	BuiltAt string // vcs.time, RFC 3339 (the commit time)
	Dirty   bool   // vcs.modified: built with uncommitted changes
}

// readBuildInfo is debug.ReadBuildInfo; tests replace it, because a test
// binary carries no vcs.* settings.
var readBuildInfo = debug.ReadBuildInfo

// BuildVersion returns the running binary's Version. The zero Version means
// no vcs info (go run, go test, a build outside git, -buildvcs=false).
func BuildVersion() Version {
	bi, ok := readBuildInfo()
	if !ok {
		return Version{}
	}
	var v Version
	for _, s := range bi.Settings {
		switch s.Key {
		case "vcs.revision":
			v.SHA = s.Value
		case "vcs.time":
			v.BuiltAt = s.Value
		case "vcs.modified":
			v.Dirty = s.Value == "true"
		}
	}
	return v
}

// Short is the 7-character SHA, plus "-dirty" when built with local changes;
// "dev" when there is no vcs info.
func (v Version) Short() string {
	if v.SHA == "" {
		return "dev"
	}
	s := v.SHA
	if len(s) > 7 {
		s = s[:7]
	}
	if v.Dirty {
		s += "-dirty"
	}
	return s
}

// Version is the running build, for the layout footer.
func (l Layout) Version() Version { return BuildVersion() }

// CommitURL is the commit's page on GitHub, or "" when Repo is empty or the
// build has no SHA. Repo is the repository name under bonzofenix ("tangotracker").
func (l Layout) CommitURL() string {
	v := BuildVersion()
	repo := strings.Trim(l.Repo, "/ ")
	if repo == "" || v.SHA == "" {
		return ""
	}
	return "https://github.com/bonzofenix/" + repo + "/commit/" + v.SHA
}

// VersionHandler serves GET /version as {"sha": "...", "built_at": "..."}.
// Mount it at VersionPath. Fields are empty strings when the binary has no
// vcs info; "dirty" is true only for a build with local changes.
func VersionHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		v := BuildVersion()
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(struct {
			SHA     string `json:"sha"`
			BuiltAt string `json:"built_at"`
			Dirty   bool   `json:"dirty,omitempty"`
		}{v.SHA, v.BuiltAt, v.Dirty})
	})
}
