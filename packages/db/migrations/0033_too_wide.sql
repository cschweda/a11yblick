-- An element wider than a window 320 pixels wide (design §5.17): how far it
-- reaches there, for the person who is asked about it. JSON: { "right": n, "cut": bool }.
alter table review_items add column too_wide text;
