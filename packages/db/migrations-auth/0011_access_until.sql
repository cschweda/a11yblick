-- An end to an editor's or an auditor's access (design §10.2). From this
-- moment the account signs nobody in and its open sessions stop working. Null:
-- no end. Admins and superadmins have none. An invitation carries a number of
-- days, counted from the day it is accepted.
alter table users add column access_until text;
alter table invitations add column access_days integer;
-- Invitations not used yet get the usual time. Accounts that exist keep theirs: no end.
update invitations set access_days = 30 where role != 'admin' and accepted_at is null and revoked_at is null;
