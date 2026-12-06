// VeriGno realm — on-chain evidence registry for prediction markets.
//
// Trust model (stated openly, see README.md): Gno has no native oracle and
// realms cannot fetch HTTP, so primary-source readings enter the chain via
// an off-chain relayer (a Node.js service reusing VeriTau's fetchers) that
// submits them from one authorized key. This is exactly the pattern live
// Onyx oracles use (waag/oracle, tapster). It is NOT a trustless oracle:
// the relayer is a single point of trust, mitigated by storing every
// reading's source URL on-chain so anyone can re-check it.
package verigno

import (
	"errors"
	"time"

	"gno.land/p/nt/avl/v0"
	"gno.land/p/nt/seqid/v0"
)

// admin is the realm deployer. It is set to the throwaway dev key used for
// the hackathon build; replace it with your own g1 address before deploying
// a realm you want to own.
var admin address = address("g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j")

// relayer is the only address allowed to submit evidence.
// Set by the admin with SetRelayer (and rotatable the same way).
var relayer address

var (
	marketSeq seqid.ID
	evidSeq   seqid.ID
	markets   avl.Tree // key: market ID (seqid string) -> *Market
	evidences avl.Tree // key: evidence ID (seqid string) -> *Evidence
)

// maxEvidenceAge is how old the latest reading may be at resolve time
// before the market resolves UNCLEAR as stale.
const maxEvidenceAge = 7 * 24 * time.Hour

// assertAdmin guards a state-mutating call. Follows the official
// security_patterns example: the realm token must be live (IsCurrent) and
// the immediate caller must be the admin. Panics revert the transaction.
func assertAdmin(cur realm) {
	if !cur.IsCurrent() {
		panic("invalid realm")
	}
	if cur.Previous().Address() != admin {
		panic("admin only")
	}
}

// assertRelayer guards evidence submission the same way.
func assertRelayer(cur realm) {
	if !cur.IsCurrent() {
		panic("invalid realm")
	}
	if cur.Previous().Address() != relayer {
		panic("relayer only")
	}
}

// SetRelayer sets (or rotates) the authorized relayer. Admin only.
func SetRelayer(cur realm, addr address) error {
	assertAdmin(cur)
	if !addr.IsValid() {
		return errors.New("invalid relayer address")
	}
	relayer = addr
	return nil
}

// Admin returns the admin address.
func Admin() address {
	return admin
}

// Relayer returns the authorized relayer address.
func Relayer() address {
	return relayer
}

// CreateMarket creates a new OPEN market and returns its ID.
// Anyone may create a market; the creator is recorded.
func CreateMarket(cur realm, question string, threshold int64, unit string) (string, error) {
	if question == "" {
		return "", errors.New("empty question")
	}
	if unit == "" {
		return "", errors.New("empty unit")
	}
	id := marketSeq.Next().String()
	m := &Market{
		ID:        id,
		Question:  question,
		Threshold: threshold,
		Unit:      unit,
		Creator:   cur.Previous().Address(),
		CreatedAt: time.Now(),
		Status:    VerdictOpen,
		Verdict:   VerdictOpen,
	}
	markets.Set(id, m)
	return id, nil
}

// SubmitEvidence records a primary-source reading for a market.
// Only the authorized relayer may call it. The observed time is passed
// as Unix seconds, NOT time.Time: gnokey's CLI cannot pass a time.Time
// argument (it fails with "unexpected type in contract arg: time.Time"),
// so the realm converts the epoch seconds with time.Unix. The observed
// time must not be in the future (relative to the block time) and the
// market must still be OPEN. Returns the evidence ID.
func SubmitEvidence(cur realm, marketID string, sourceURL string, value int64, observedAtUnix int64) (string, error) {
	assertRelayer(cur)
	if sourceURL == "" {
		return "", errors.New("empty source URL")
	}
	observedAt := time.Unix(observedAtUnix, 0)
	if observedAt.After(time.Now()) {
		return "", errors.New("observed time is in the future")
	}
	m, ok := markets.Get(marketID).(*Market)
	if !ok || m == nil {
		return "", errors.New("unknown market")
	}
	if m.Status != VerdictOpen {
		return "", errors.New("market already resolved")
	}
	id := evidSeq.Next().String()
	ev := &Evidence{
		ID:         id,
		MarketID:   marketID,
		SourceURL:  sourceURL,
		Value:      value,
		ObservedAt: observedAt,
		Relayer:    cur.Previous().Address(),
	}
	evidences.Set(id, ev)
	// The tree holds a pointer, so mutating the market updates stored state.
	m.LatestValue = value
	m.LatestSource = sourceURL
	m.LatestAt = observedAt
	m.EvidenceCount++
	return id, nil
}

// Resolve settles a market deterministically from its latest evidence.
// Anyone may call it. It is idempotent: resolving an already-resolved
// market returns the stored verdict.
func Resolve(_ realm, marketID string) (Verdict, error) {
	m, ok := markets.Get(marketID).(*Market)
	if !ok || m == nil {
		return "", errors.New("unknown market")
	}
	if m.Status != VerdictOpen {
		return m.Verdict, nil
	}
	v := resolveVerdict(m, time.Now())
	m.Status = v
	m.Verdict = v
	m.ResolvedAt = time.Now()
	return v, nil
}

// resolveVerdict is the pure resolution rule, kept separate so tests can
// drive it with an explicit clock:
//   - no evidence -> UNCLEAR
//   - latest reading dated in the future, or older than maxEvidenceAge
//     at resolve time -> UNCLEAR (stale)
//   - otherwise value >= threshold -> YES, value < threshold -> NO
func resolveVerdict(m *Market, now time.Time) Verdict {
	if m.EvidenceCount == 0 {
		return VerdictUnclear
	}
	if m.LatestAt.After(now) {
		return VerdictUnclear
	}
	if now.Sub(m.LatestAt) > maxEvidenceAge {
		return VerdictUnclear
	}
	if m.LatestValue >= m.Threshold {
		return VerdictYes
	}
	return VerdictNo
}

// GetMarket returns a market by ID, or nil if it does not exist.
func GetMarket(marketID string) *Market {
	m, _ := markets.Get(marketID).(*Market)
	return m
}

// MarketCount returns the number of markets.
func MarketCount() int {
	return markets.Size()
}

// EvidenceCount returns the number of evidence records.
func EvidenceCount() int {
	return evidences.Size()
}

// ListMarkets returns all markets in ID order (oldest first).
func ListMarkets() []*Market {
	out := []*Market{}
	markets.Iterate("", "", func(key string, value any) bool {
		if m, ok := value.(*Market); ok {
			out = append(out, m)
		}
		return false
	})
	return out
}

// MarketEvidence returns the evidence trail for one market, oldest first.
func MarketEvidence(marketID string) []*Evidence {
	out := []*Evidence{}
	evidences.Iterate("", "", func(key string, value any) bool {
		if ev, ok := value.(*Evidence); ok && ev.MarketID == marketID {
			out = append(out, ev)
		}
		return false
	})
	return out
}
