-- How many notes an account has added lately is asked before each new one.
create index notes_writer on notes(by_email, at);
