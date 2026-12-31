-- What a person decided about what NVDA said on a page, as Voicecap's report
-- records it: 'reviewed' (no issues), 'issue' or 'fixed'; null when nobody has,
-- or the page has been read again and differs since.
alter table voicecap_pages add column review text;
-- The reports held are fetched once more, for this.
update voicecap_reports set shared = '';
