// PKGPATH: gno.land/r/test
// End-to-end filetest for the VeriGno realm. Run with:
//   GNOROOT=$HOME/gno-src gno test .
// from inside ~/gno-src/examples/gno.land/r/verigno-test/ (in-tree copy).
// NOTE: _test.gno files cannot run on the precompiled gno v1.8.1 binary
// (proven: official avl tests fail identically with "could not import
// testing"), and filetests cannot set the caller identity (no "testing"
// package in filetests either), so this filetest covers the auth-free
// paths: market creation + validation, Resolve with no evidence, and
// Render. SubmitEvidence/Resolve YES/NO/stale are verified by the
// on-chain end-to-end run on Onyx (see relayer + deploy notes), where the
// authorized relayer key can actually sign.
package test

import (
	"strings"

	"gno.land/r/g1w5quqr3rgp7cl3rup0klpzwwsqx534ugfp2d8j/verigno"
)

func main(cur realm) {
	// Validation errors.
	_, err := verigno.CreateMarket(cross(cur), "", 85, "cm")
	println("empty question err:", err)
	_, err = verigno.CreateMarket(cross(cur), "Q?", 85, "")
	println("empty unit err:", err)

	// Market 0: no evidence -> UNCLEAR, and resolving closes it.
	id0, err := verigno.CreateMarket(cross(cur), "Rhine level at Kaub on Dec 9 at or above 85 cm", 85, "cm")
	println("m0:", id0, err)
	v, err := verigno.Resolve(cross(cur), id0)
	println("m0 resolve:", string(v), err)
	v, err = verigno.Resolve(cross(cur), id0)
	println("m0 re-resolve (idempotent):", string(v), err)

	// Unknown market -> error.
	_, err = verigno.Resolve(cross(cur), "9999999")
	println("unknown resolve err:", err)

	// Second market stays OPEN; Render shows it.
	id1, _ := verigno.CreateMarket(cross(cur), "Node.js v26.14.0 released by Dec 9", 1, "release")
	println("m1:", id1)
	println("count:", verigno.MarketCount())
	println("m1 status:", string(verigno.GetMarket(id1).Status))
	println("render has Rhine:", strings.Contains(verigno.Render(""), "Rhine"))
	println("render has Node:", strings.Contains(verigno.Render(""), "Node.js"))
	println("render detail has threshold:", strings.Contains(verigno.Render(id1), "Threshold"))
}

// Output:
// empty question err: empty question
// empty unit err: empty unit
// m0: 0000001 undefined
// m0 resolve: UNCLEAR undefined
// m0 re-resolve (idempotent): UNCLEAR undefined
// unknown resolve err: unknown market
// m1: 0000002
// count: 2
// m1 status: OPEN
// render has Rhine: true
// render has Node: true
// render detail has threshold: true
