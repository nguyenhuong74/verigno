// VeriGno types — on-chain evidence registry for prediction markets.
package verigno

import "time"

// Verdict is the outcome of a resolved market.
type Verdict string

const (
	VerdictOpen    Verdict = "OPEN"
	VerdictYes     Verdict = "YES"
	VerdictNo      Verdict = "NO"
	VerdictUnclear Verdict = "UNCLEAR"
)

// Market is a prediction-market question with a numeric threshold.
// The question must be phrased so that "observed value >= threshold"
// means YES (e.g. "Rhine level at Kaub on Dec 9 is at or above 85 cm").
// Values are int64 in the market's Unit; fractional quantities must be
// scaled by the market creator (e.g. store hundredths).
type Market struct {
	ID            string
	Question      string
	Threshold     int64
	Unit          string
	Creator       address
	CreatedAt     time.Time
	Status        Verdict // OPEN until Resolve runs
	Verdict       Verdict // final verdict once resolved
	ResolvedAt    time.Time
	LatestValue   int64
	LatestSource  string
	LatestAt      time.Time
	EvidenceCount int
}

// Evidence is one primary-source reading pushed on-chain by the relayer.
// The SourceURL is stored on-chain so anyone can re-check the reading
// against the original record.
type Evidence struct {
	ID         string
	MarketID   string
	SourceURL  string
	Value      int64
	ObservedAt time.Time
	Relayer    address
}
