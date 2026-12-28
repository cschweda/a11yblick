-- While a site is being rebuilt none of its scans start (design §17.3): its
-- pages would change half way through. Until when, at the latest: it ends by
-- itself, so that nothing is held for ever if nobody takes it back.
alter table sites add column held_until text;
