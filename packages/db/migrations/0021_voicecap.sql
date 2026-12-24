-- What NVDA said on a page, from the reports Voicecap publishes (design §17).
-- Shown beside the page's results with its date; never in the score.
create table voicecap_reports (
  address      text primary key,
  report_url   text not null,
  -- the list's own stamp for it: the report is fetched again when it changes
  shared       text not null,
  made_at      text not null,
  screen_reader text not null,
  -- set when the runs read a copy of the site at another address
  copy_note    text,
  fetched_at   text not null
);
create table voicecap_pages (
  address      text not null references voicecap_reports (address) on delete cascade,
  page_key     text not null,
  read_on      text,
  complete     integer not null,
  result       text,
  -- JSON: { read, headings, tab }, lines spoken in each pass
  lines        text not null,
  -- JSON: the first lines spoken, with addresses and numbers taken out
  first_lines  text not null,
  problems     integer not null,
  primary key (address, page_key)
);
create index voicecap_pages_by_key on voicecap_pages (page_key);
