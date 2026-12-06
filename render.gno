// Render serves the market board as Markdown (gnoweb).
// Render("") shows all markets; Render("<market ID>") shows one market's
// detail page with its full evidence trail.
package verigno

import (
	"strconv"
	"strings"

	"gno.land/p/nt/ufmt/v0"
)

// escapeText neutralises Markdown/HTML injection in user-supplied strings
// rendered by Render. Kept local (instead of p/nt/markdown/sanitize) so the
// realm has no dependency on the stdlib html package, whose test files
// cannot be compiled by `gno test` on this toolchain (they import "testing").
func escapeText(s string) string {
	s = strings.ReplaceAll(s, "&", "&amp;")
	s = strings.ReplaceAll(s, "<", "&lt;")
	s = strings.ReplaceAll(s, ">", "&gt;")
	s = strings.ReplaceAll(s, "`", "&#96;")
	s = strings.ReplaceAll(s, "[", "&#91;")
	s = strings.ReplaceAll(s, "]", "&#93;")
	return s
}

func Render(path string) string {
	if path != "" {
		if m := GetMarket(path); m != nil {
			return renderMarket(m)
		}
	}
	out := "# VeriGno — on-chain evidence registry\n\n"
	out += "Paste a market question; VeriGno records the primary-source reading on-chain and resolves the market. Every number is checkable, not trusted.\n\n"
	out += "Admin: `" + admin.String() + "`\n\n"
	if relayer.IsValid() {
		out += "Relayer: `" + relayer.String() + "`\n\n"
	} else {
		out += "Relayer: (not set yet — the admin must call SetRelayer)\n\n"
	}
	if MarketCount() == 0 {
		out += "No markets yet.\n"
		return out
	}
	for _, m := range ListMarkets() {
		out += renderMarketSummary(m)
		out += "---\n\n"
	}
	return out
}

func renderMarketSummary(m *Market) string {
	out := "## " + escapeText(m.Question) + "\n\n"
	out += ufmt.Sprintf("**ID:** `%s` · **Threshold:** %d %s · **Status:** %s\n\n",
		m.ID, m.Threshold, escapeText(m.Unit), string(m.Status))
	if m.EvidenceCount > 0 {
		gap := m.LatestValue - m.Threshold
		gapStr := strconv.Itoa(int(gap))
		if gap >= 0 {
			gapStr = "+" + gapStr
		}
		out += ufmt.Sprintf("Latest reading: **%d %s** (gap %s) from %s, observed %s.\n\n",
			m.LatestValue, escapeText(m.Unit), gapStr,
			escapeText(m.LatestSource),
			m.LatestAt.Format("02 Jan 2006 15:04 UTC"))
	} else {
		out += "No evidence yet.\n\n"
	}
	if m.Status != VerdictOpen {
		out += ufmt.Sprintf("**Verdict: %s** (resolved %s)\n\n",
			string(m.Verdict), m.ResolvedAt.Format("02 Jan 2006 15:04 UTC"))
	}
	return out
}

func renderMarket(m *Market) string {
	out := renderMarketSummary(m)
	out += "### Evidence trail\n\n"
	trail := MarketEvidence(m.ID)
	if len(trail) == 0 {
		out += "No evidence submitted yet.\n"
		return out
	}
	for _, ev := range trail {
		out += ufmt.Sprintf("- **%d %s** — %s, observed %s, by `%s`\n",
			ev.Value, escapeText(m.Unit),
			escapeText(ev.SourceURL),
			ev.ObservedAt.Format("02 Jan 2006 15:04 UTC"),
			ev.Relayer.String())
	}
	return out
}
