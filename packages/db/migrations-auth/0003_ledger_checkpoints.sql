-- Checkpoints of the scan ledger: its newest hash, copied here as scans
-- finish. The worker writes the ledger and cannot open this database, so a
-- ledger rewritten from the worker's side no longer matches what is here.
create table ledger_checkpoints (
  seq  integer primary key,
  hash text not null,
  at   text not null
) strict;
