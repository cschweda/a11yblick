-- A page a superadmin chose for the public Proof page (design §10.5). The
-- choice itself is kept with the accounts, which the scanner cannot open;
-- this only tells the scanner to take a clean picture of the page.
alter table pages add column proof_picture integer not null default 0 check (proof_picture in (0, 1));
