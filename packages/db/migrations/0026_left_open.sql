-- What was open for a person on the page in this scan: the numbers of its
-- review items about WCAG 2.1 A and AA. Whether a score may be 100 is read
-- from here, so that a scan under way, or cancelled, moves no score (design
-- §7.3; sixth security audit). Null for results kept before this.
alter table page_results add column left_open text;
