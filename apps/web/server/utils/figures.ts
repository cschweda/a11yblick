import type { LedgerTotals } from "@a11yblick/db";
import coverage from "../../../../rule-map/coverage.json";
import { core } from "./core";

// The figures on the sign-in page. What was counted is remembered, so each
// time only what is new in the ledger is read; a long first count is done in
// parts, and the app answers others in between.

export interface Figures {
  at: string;
  since: string | null;
  pages: number;
  checks: number;
  scans: number;
  sites: number;
  files: number;
  requirements: { all: number; tested: number };
  traps: { held: number; total: number } | null;
  tests: { passed: number; total: number } | null;
}

const KEEP_MS = 60_000;
let counted: LedgerTotals | null = null;
let last: Figures | null = null;
let counting: Promise<Figures> | null = null;

async function count(): Promise<Figures> {
  const { db, lib } = await core();
  for (;;) {
    const step = lib.ledgerTotals(db, counted);
    counted = step.totals;
    if (step.done) break;
    await new Promise((resolve) => setImmediate(resolve));
  }
  const { since, pages, checks, scans } = counted;
  const proof = lib.loadProof() as { traps?: Figures["traps"]; tests?: Figures["tests"] } | null;
  last = {
    at: new Date().toISOString(),
    since,
    pages,
    checks,
    scans,
    ...lib.presentTotals(db),
    requirements: { all: coverage.criteria, tested: coverage.tested },
    traps: proof?.traps ? { held: proof.traps.held, total: proof.traps.total } : null,
    tests: proof?.tests ? { passed: proof.tests.passed, total: proof.tests.total } : null,
  };
  return last;
}

/** Counted at most once a minute, however many ask. */
export function figures(): Promise<Figures> | Figures {
  if (last && Date.now() - Date.parse(last.at) < KEEP_MS) return last;
  return (counting ??= count().finally(() => (counting = null)));
}
