// Tests for the VeriGno realm. Run with: gno test . -v
package verigno

import (
	"strings"
	"testing"
	"time"

	"gno.land/p/nt/testutils/v0"
)

// setupMarket creates one market as alice and returns its ID.
func setupMarket(cur realm, t *testing.T, question string, threshold int64, unit string) string {
	t.Helper()
	alice := testutils.TestAddress("alice")
	testing.SetRealm(testing.NewUserRealm(alice))
	id, err := CreateMarket(cross(cur), question, threshold, unit)
	if err != nil {
		t.Fatalf("CreateMarket failed: %v", err)
	}
	return id
}

// setupRelayer sets the relayer as admin and returns its address.
func setupRelayer(cur realm, t *testing.T) address {
	t.Helper()
	relayerAddr := testutils.TestAddress("relayer")
	testing.SetRealm(testing.NewUserRealm(admin))
	if err := SetRelayer(cross(cur), relayerAddr); err != nil {
		t.Fatalf("SetRelayer failed: %v", err)
	}
	return relayerAddr
}

// submitEvidenceAs submits one reading as the given caller.
func submitEvidenceAs(cur realm, t *testing.T, caller address, marketID, source string, value int64) string {
	t.Helper()
	testing.SetRealm(testing.NewUserRealm(caller))
	id, err := SubmitEvidence(cross(cur), marketID, source, value, time.Now().Unix())
	if err != nil {
		t.Fatalf("SubmitEvidence failed: %v", err)
	}
	return id
}

func TestCreateMarket(cur realm, t *testing.T) {
	before := MarketCount()
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	if id == "" {
		t.Fatal("expected a non-empty market ID")
	}
	if MarketCount() != before+1 {
		t.Fatalf("expected market count %d, got %d", before+1, MarketCount())
	}
	m := GetMarket(id)
	if m == nil {
		t.Fatal("GetMarket returned nil for a created market")
	}
	if m.Question != "Rhine level at Kaub on Dec 9 at or above 85 cm" {
		t.Fatalf("wrong question: %q", m.Question)
	}
	if m.Threshold != 85 || m.Unit != "cm" {
		t.Fatalf("wrong threshold/unit: %d %s", m.Threshold, m.Unit)
	}
	if m.Status != VerdictOpen {
		t.Fatalf("new market should be OPEN, got %s", m.Status)
	}
	if m.Creator != testutils.TestAddress("alice") {
		t.Fatalf("wrong creator: %s", m.Creator)
	}
}

func TestCreateMarketValidation(cur realm, t *testing.T) {
	alice := testutils.TestAddress("alice")
	testing.SetRealm(testing.NewUserRealm(alice))
	if _, err := CreateMarket(cross(cur), "", 85, "cm"); err == nil {
		t.Fatal("expected error for empty question")
	}
	if _, err := CreateMarket(cross(cur), "Some question", 85, ""); err == nil {
		t.Fatal("expected error for empty unit")
	}
}

func TestSetRelayerAdminOnly(cur realm, t *testing.T) {
	attacker := testutils.TestAddress("mallory")
	testing.SetRealm(testing.NewUserRealm(attacker))
	if rec := revive(func() { SetRelayer(cross(cur), testutils.TestAddress("relayer")) }); rec == nil {
		t.Fatal("expected non-admin SetRelayer to panic")
	}
	relayerAddr := setupRelayer(cur, t)
	if Relayer() != relayerAddr {
		t.Fatalf("expected relayer %s, got %s", relayerAddr, Relayer())
	}
	// Invalid address is a plain error, not a panic.
	testing.SetRealm(testing.NewUserRealm(admin))
	if err := SetRelayer(cross(cur), address("")); err == nil {
		t.Fatal("expected error for invalid relayer address")
	}
}

func TestSubmitEvidenceRelayerOnly(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	relayerAddr := setupRelayer(cur, t)

	// Anyone who is not the relayer must panic (state reverts).
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("mallory")))
	if rec := revive(func() {
		SubmitEvidence(cross(cur), id, "https://www.pegelonline.wsv.de/gast/stammdaten?pegelnr=239002", 98, time.Now().Unix())
	}); rec == nil {
		t.Fatal("expected non-relayer SubmitEvidence to panic")
	}
	if EvidenceCount() != 0 {
		t.Fatal("reverted submission must not leave evidence behind")
	}

	// The relayer succeeds and the market's latest reading updates.
	evID := submitEvidenceAs(cur, t, relayerAddr, id, "https://www.pegelonline.wsv.de/gast/stammdaten?pegelnr=239002", 98)
	if evID == "" {
		t.Fatal("expected a non-empty evidence ID")
	}
	m := GetMarket(id)
	if m.LatestValue != 98 || m.EvidenceCount != 1 {
		t.Fatalf("latest reading not recorded: value=%d count=%d", m.LatestValue, m.EvidenceCount)
	}
	if m.LatestSource != "https://www.pegelonline.wsv.de/gast/stammdaten?pegelnr=239002" {
		t.Fatalf("wrong source URL stored: %q", m.LatestSource)
	}
	trail := MarketEvidence(id)
	if len(trail) != 1 || trail[0].ID != evID {
		t.Fatalf("evidence trail wrong: %+v", trail)
	}
}

func TestSubmitEvidenceValidation(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	relayerAddr := setupRelayer(cur, t)

	testing.SetRealm(testing.NewUserRealm(relayerAddr))
	if _, err := SubmitEvidence(cross(cur), "no-such-market", "https://example.com", 98, time.Now().Unix()); err == nil {
		t.Fatal("expected error for unknown market")
	}
	if _, err := SubmitEvidence(cross(cur), id, "", 98, time.Now().Unix()); err == nil {
		t.Fatal("expected error for empty source URL")
	}
	if _, err := SubmitEvidence(cross(cur), id, "https://example.com", 98, time.Now().Add(time.Hour).Unix()); err == nil {
		t.Fatal("expected error for future observed time")
	}
}

func TestResolveYes(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	relayerAddr := setupRelayer(cur, t)
	submitEvidenceAs(cur, t, relayerAddr, id, "https://www.pegelonline.wsv.de/", 98)
	v, err := Resolve(cross(cur), id)
	if err != nil {
		t.Fatalf("Resolve failed: %v", err)
	}
	if v != VerdictYes {
		t.Fatalf("expected YES for 98 >= 85, got %s", v)
	}
	if m := GetMarket(id); m.Status != VerdictYes || m.Verdict != VerdictYes {
		t.Fatalf("market not marked YES: status=%s verdict=%s", m.Status, m.Verdict)
	}
}

func TestResolveNo(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	relayerAddr := setupRelayer(cur, t)
	submitEvidenceAs(cur, t, relayerAddr, id, "https://www.pegelonline.wsv.de/", 80)
	v, err := Resolve(cross(cur), id)
	if err != nil {
		t.Fatalf("Resolve failed: %v", err)
	}
	if v != VerdictNo {
		t.Fatalf("expected NO for 80 < 85, got %s", v)
	}
}

func TestResolveUnclearNoEvidence(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	v, err := Resolve(cross(cur), id)
	if err != nil {
		t.Fatalf("Resolve failed: %v", err)
	}
	if v != VerdictUnclear {
		t.Fatalf("expected UNCLEAR with no evidence, got %s", v)
	}
}

func TestResolveVerdictStaleAndFuture(t *testing.T) {
	now := time.Now()
	fresh := &Market{EvidenceCount: 1, LatestValue: 98, Threshold: 85, LatestAt: now.Add(-time.Hour)}
	if v := resolveVerdict(fresh, now); v != VerdictYes {
		t.Fatalf("fresh 98 >= 85 should be YES, got %s", v)
	}
	stale := &Market{EvidenceCount: 1, LatestValue: 98, Threshold: 85, LatestAt: now.Add(-8 * 24 * time.Hour)}
	if v := resolveVerdict(stale, now); v != VerdictUnclear {
		t.Fatalf("8-day-old reading should be UNCLEAR, got %s", v)
	}
	future := &Market{EvidenceCount: 1, LatestValue: 98, Threshold: 85, LatestAt: now.Add(time.Hour)}
	if v := resolveVerdict(future, now); v != VerdictUnclear {
		t.Fatalf("future-dated reading should be UNCLEAR, got %s", v)
	}
	low := &Market{EvidenceCount: 1, LatestValue: 80, Threshold: 85, LatestAt: now.Add(-time.Hour)}
	if v := resolveVerdict(low, now); v != VerdictNo {
		t.Fatalf("fresh 80 < 85 should be NO, got %s", v)
	}
}

func TestResolveIdempotent(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	relayerAddr := setupRelayer(cur, t)
	submitEvidenceAs(cur, t, relayerAddr, id, "https://www.pegelonline.wsv.de/", 98)
	first, err := Resolve(cross(cur), id)
	if err != nil {
		t.Fatalf("first Resolve failed: %v", err)
	}
	second, err := Resolve(cross(cur), id)
	if err != nil {
		t.Fatalf("second Resolve failed: %v", err)
	}
	if first != second || first != VerdictYes {
		t.Fatalf("resolve not idempotent: %s then %s", first, second)
	}
	// No more evidence may be submitted once resolved.
	testing.SetRealm(testing.NewUserRealm(relayerAddr))
	if _, err := SubmitEvidence(cross(cur), id, "https://www.pegelonline.wsv.de/", 99, time.Now().Unix()); err == nil {
		t.Fatal("expected error submitting evidence to a resolved market")
	}
}

func TestRender(cur realm, t *testing.T) {
	id := setupMarket(cur, t, "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	relayerAddr := setupRelayer(cur, t)
	submitEvidenceAs(cur, t, relayerAddr, id, "https://www.pegelonline.wsv.de/", 98)
	if _, err := Resolve(cross(cur), id); err != nil {
		t.Fatalf("Resolve failed: %v", err)
	}
	out := Render("")
	for _, want := range []string{"VeriGno", "Rhine level at Kaub", "85 cm", "98", "YES"} {
		if !strings.Contains(out, want) {
			t.Fatalf("render missing %q:\n%s", want, out)
		}
	}
	detail := Render(id)
	if !strings.Contains(detail, "Evidence trail") || !strings.Contains(detail, "pegelonline") {
		t.Fatalf("market detail page missing evidence trail:\n%s", detail)
	}
}
