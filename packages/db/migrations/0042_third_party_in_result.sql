-- The third-party content a page linked to or showed in this scan: the numbers
-- of its items, each with 1 if it was shown in a frame. Whether an item that
-- nobody has passed keeps a score from 100 is read from here, so that a scan
-- under way, or cancelled, moves no score (design §7.2, §7.3). Null: none.
alter table page_results add column third_party text;
update page_results set third_party = (select json_group_array(json_array(l.content_id, l.how <> 'link')) from elsewhere_links l where l.page_id = page_results.page_id)
  where exists (select 1 from elsewhere_links l where l.page_id = page_results.page_id);
