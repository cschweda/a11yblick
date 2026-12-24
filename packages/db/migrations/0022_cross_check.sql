-- What a third engine said about the page, beside the score (design §5.14).
-- JSON: { version, criteria: { "1.1.1": "passed" | "failed" | "unsure" }, failures, alone, unplaced };
-- { "ran": false } when it could not be run here; null when it was not asked.
alter table page_results add column cross_check text;
