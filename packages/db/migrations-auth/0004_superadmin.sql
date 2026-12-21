-- Four roles (design §10.2): superadmin, admin, editor, viewer ("auditor" on
-- screen). The role column keeps its three values, so no table is rebuilt:
-- a superadmin is an admin with this flag. Everyone who was an admin before
-- this migration could do everything, and still can.
alter table users add column superadmin integer not null default 0;
alter table invitations add column superadmin integer not null default 0;
update users set superadmin = 1 where role = 'admin';
update invitations set superadmin = 1 where role = 'admin';
