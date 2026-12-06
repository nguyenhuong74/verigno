// PKGPATH: gno.land/r/test
// Filetest for the VeriGno realm.
//
// _test.gno files cannot run on the precompiled gno v1.8.1 binary on this VM
// (the runner cannot resolve the "testing" import — proven: even the
// official avl package tests and the treasury filetests fail identically),
// so the realm logic is verified here with a filetest instead. This
// filetest deliberately imports NOTHING named "testing": the AVL filetests
// (which also avoid it) pass on this toolchain, the treasury ones (which
// use it) do not.
//
// What this filetest can cover without a caller switch: CreateMarket +
// validation, the admin-only and relayer-only guards (both must panic),
// Resolve UNCLEAR with no evidence, Resolve on an unknown market, and
// the Render board. The happy path (relayer submits a reading, Resolve
// returns YES / NO / UNCLEAR-stale) cannot be driven offline without
// testing.SetRealm, so it is verified LIVE on the Onyx testnet instead
// (see the relayer + deploy notes in the repo README).
//
// Run with: gno test .  (from the realm directory, GNOROOT set)
// or: gno test . -update-golden-tests  (to regenerate the golden block)
package test

import (
	"strings"
	"time"

	"gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno"
)

func main(cur realm) {
	// 1. Create a market as the test realm; validation rejects bad input.
	id, err := verigno.CreateMarket(cross(cur), "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	if err != nil {
		panic("CreateMarket failed: " + err.Error())
	}
	println("market created:", id != "")
	println("market count:", verigno.MarketCount())
	if _, err := verigno.CreateMarket(cross(cur), "", 85, "cm"); err == nil {
		panic("expected error for empty question")
	}
	if _, err := verigno.CreateMarket(cross(cur), "Some question", 85, ""); err == nil {
		panic("expected error for empty unit")
	}
	println("validation rejected bad markets")

	// 2. SetRelayer as a non-admin must panic (admin is the deployer key).
	rec := revive(func() {
		verigno.SetRelayer(cross(cur), verigno.Admin())
	})
	println("non-admin SetRelayer panicked:", rec != nil)

	// 3. SubmitEvidence as a non-relayer must panic and leave no evidence.
	rec = revive(func() {
		verigno.SubmitEvidence(cross(cur), id, "https://example.com", 98, time.Now().Unix())
	})
	println("non-relayer SubmitEvidence panicked:", rec != nil)
	println("evidence count after revert:", verigno.EvidenceCount())

	// 4. Resolve with no evidence -> UNCLEAR; unknown market -> error.
	v, err := verigno.Resolve(cross(cur), id)
	if err != nil {
		panic("Resolve failed: " + err.Error())
	}
	println("resolve no evidence:", string(v))
	if _, err := verigno.Resolve(cross(cur), "no-such-market"); err == nil {
		panic("expected error resolving unknown market")
	}
	println("resolve unknown market rejected")

	// 5. Render board shows the market.
	out := verigno.Render("")
	println("render has question:", strings.Contains(out, "Rhine level at Kaub"))
	println("render has threshold:", strings.Contains(out, "85 cm"))
	println("render has UNCLEAR:", strings.Contains(out, "UNCLEAR"))
}

// Output:
// market created: true
// market count: 1
// validation rejected bad markets
// non-admin SetRelayer panicked: true
// non-relayer SubmitEvidence panicked: true
// evidence count after revert: 0
// resolve no evidence: UNCLEAR
// resolve unknown market rejected
// render has question: true
// render has threshold: true
// render has UNCLEAR: true
