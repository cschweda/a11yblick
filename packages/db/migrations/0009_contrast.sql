-- Contrast measured from the page as drawn, for a contrast item the engines
-- could not decide (design §5.9). JSON, or null when nothing was measured.
-- Evidence shown to the reviewer; the score never reads it.
alter table review_items add column measured text;
-- 1 when the measured ratio meets what WCAG asks, 0 when it does not: so the
-- list can be narrowed to the ones that need a person first.
alter table review_items add column measured_meets integer;
