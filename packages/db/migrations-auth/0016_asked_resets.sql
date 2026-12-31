-- A link for a new password that somebody asked for on the sign-in page, and
-- that went to the account's own address: not made by a superadmin, nor on the
-- server. It works only while two-step sign-in is on (design §10.2).
alter table password_resets add column asked integer not null default 0;
