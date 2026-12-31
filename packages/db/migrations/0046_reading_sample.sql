-- How the pages of a Voicecap report were chosen, when it read a sample of a
-- large site: JSON; {} when the report declares no sample; null until the
-- report has been fetched for this.
alter table voicecap_reports add column sample text;
-- The reports held are fetched once more, for this.
update voicecap_reports set shared = '';
