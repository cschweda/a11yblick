# Changelog

All notable changes to a11yblick are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

Any release that changes scores says so under **Scoring**, with the reason.

## [Unreleased]

### Added

- **Sites can be tagged, and listed by tag.** In a site’s settings, an admin gives it one or more of eight tags: Website, Web app, Documentation, Project, Data, Program, Internal and Archive. The tags stand on the site’s card on the Sites screen and on the public summary. A click on one lists only the sites that have it, with a notice of how many there are in all and how many are not shown. The choice is in the address, so it can be bookmarked or sent. Nothing is tagged until an admin does it. No scan and no score depends on a tag.

### Security

- Five packages that only the build uses (node-forge, glob, minimatch, tar, @isaacs/nonrecursive-glob-match) are raised to versions without published advisories: 20 advisories, 6 of them high. None of these packages is in the app that runs, whose own packages had no known advisory.

## [1.0.112] - 2027-01-01

### Added

- **The boxes for the six-digit code show that the code is being checked.** As soon as the sixth digit is in, a turning ring and “Checking the code…” stand under them, then “Code accepted. Signing in…”. A wrong code is still reported above the boxes. Screen readers are told the same.

### Fixed

- **Text that is faded by something other than its color was measured as if it were not.** Where the engines cannot tell the contrast of a text, a11yblick measures it for the person who judges. It took the color of the text from the style sheet, so black text made pale by opacity, a filter or a layer over it could measure 21 to 1 where it was under 3 to 1. Both colors are now read from the page as drawn.
- **The background is read at every pixel behind the words, and only there.** It was read at fifteen points of the whole box, so a narrow dark band could be missed, and a picture beside the words could count against them.
- **An outline or a shadow round the letters is compared with the letters too,** and the lowest ratio counts.
- **See-through gray text was measured paler or brighter than it is.** Its transparency was taken into account twice.
- **Labels inside drawings (SVG) that only Alfa asked about are measured.** They were not found.
- **A text with a style of its own stayed hidden after it was measured, on a site whose Content-Security-Policy forbids style attributes.** It is shown again, as it was. What was done on the page after the measurement, such as its picture, could miss that text.

### Changed

- **“Pass all” for contrast covers only what was measured the new way.** What was measured earlier and not judged yet is counted apart until its page is tested again. A pass already given stands until a scan measures it; if the new measurement falls short, the question is open again, and says who had passed it.
- **Needs review says how many pixels were compared, and when a text is drawn in another color than its own.** The spreadsheet says the second too.
- **Score verification has a record of every pass that rested on the earlier measurement, measured again.** It is shown to people who are signed in.
- **The documentation names three kinds of text whose contrast no engine looks at:** the hint inside an empty field, words added by a style sheet, and text under the pointer.

### Security

- What a scanned page can ask of the new measurement is limited, in number and in time. Found by an automated review before the release; no released version had the fault.

### Scoring

The formula is unchanged (6), and no test’s result changes. Of the 1,781 passes that rested on the earlier measurement, 1,778 meet the limit when measured the new way, none falls short, and 3 have no text to measure. Those 3, and 10 labels of a map that its lines cross, are asked again at the next scan of their pages. Until a person has judged them, the scores of the two sites they are on can be slightly lower.

## [1.0.111] - 2026-12-31

### Added

- **Pointing at a numbered dotted line on a score graph marks its explanation in the list below,** while the pointer is on it, and names the change directly under the graph, also where the list is folded. On a touch screen, tap the line. On the overview of a site, the public summary and each site’s own summary page.

### Changed

- **Editors can start a full scan** of the sites they are given, as they already could a scan of what changed or of chosen pages, so that they see how the content they published does. Rebuilding a site, setting its schedule and cancelling a scan that runs still need the admin level. Auditors can start neither a scan nor a rebuild, as before.

### Security

- **A test now tries every address of the app that changes or starts something as an auditor,** and requires that each refuses and that nothing changes. It reads the addresses from the source, so one added later is tried too. The one thing an auditor can start is the check of the scan ledger, which changes no result and is noted in the audit log. What concerns a person’s own sign-in is outside this test and has tests of its own.

## [1.0.110] - 2026-12-31

### Added

- **Documentation, at [docs.a11yblick.com](https://docs.a11yblick.com/).** The first half is in plain language for managers, auditors, lawyers and content editors: what a score means, what holds it below 100, what no automated test covers, and what is kept as evidence. The second half is technical: how it works inside, the formula, the command line, the check of a pull request, and how to install and look after a copy. It has a search that runs in the reader’s own browser, and sets no cookies. The app links to it at the top and in the bar at the foot of every page, and so does a11yblick.com.

### Changed

- **The comparison with Siteimprove says more about levels and files.** The score counts WCAG 2.1 Levels A and AA. Level AAA is built in, optional, and never in the score. Files are graded by ICJIA’s own File Accessibility Audit, without AI, and repaired by their author or a remediator.

## [1.0.109] - 2026-12-31

### Added

- **A comparison with Siteimprove near the top of the README and on the home page of a11yblick.com,** function by function, with what each does that the other does not, the source of every statement about Siteimprove, and “Planned” where a11yblick does not have a function yet. [How it compares](https://a11yblick.com/compare/) has the same table and four other products.

### Changed

- **The bar at the top shows the email address of the account that is signed in,** in place of the words “Your account”. It opens the same page.

### Fixed

The corrections of the fourteenth security audit. All of the faults were in released versions. The audit is described in the README and on the Security page.

- **An edit that changed nothing but a value such as a color code, a hexadecimal identifier or a number in a file name was not noticed by an incremental scan,** and waited for the next full scan. The next incremental scan of each site reads every page once, because the comparison is a new one.
- **A page whose latest scan was cancelled is read again.** An edit read only by the cancelled scan was taken as already known.
- **A failure inside embedded content was called fixed when that content had only failed to load.** It now stays open until a scan has read the content.
- **New third-party content on a page that is otherwise unchanged keeps the site from 100,** as it does on a changed page.
- **A list of third-party content that is cut at its limit says so,** and the site cannot show 100.
- **After a cancelled scan the site's card and its score agree on third-party content.** A question for a person is not lost when two scans overlap.
- **“What is left” on a site's public page names everything that is left,** third-party content and pages that were not read included, and not only the failed tests.
- **The email about new findings** counts new failures of an issue that somebody had acknowledged, and leaves out third-party content that was tested and needs nobody.
- **A site with a very large number of third-party links can no longer use up the web app's memory,** and an address full of slashes, or a very long pasted list of pages, no longer holds it up. On a site whose pages are told apart by what follows the “#”, a pasted address queues the page that was written.
- **A report shared by link closes when its site is put behind a password,** and none can be made for such a site.
- **A restore of the accounts keeps an ended password ended,** keeps the wrong codes counted since the backup, and keeps a phone connected since.
- **A link for a new password that was asked for on the sign-in page does not end a lock** when wrong codes had been typed. Requests from one large IPv6 network share one allowance.
- **Links in emails and shared reports always begin with the address set for the app.** Public pages are worked out two at a time for one network. A supplied picture is stored with a plain header of the app's own, and two more special network addresses are refused to the scanner.

### Scoring

- The formula is the same. A site can show 99.9 where it showed 100 before, for third-party content that had been missed, a frame that did not load, or a list that was cut. It can show a lower score where a failure in embedded content had wrongly been taken as fixed.

## [1.0.108] - 2026-12-31

### Added

- **“Forgot your password?” on the sign-in page.** Where email is set up, a person can ask for a link to choose a new password. It is sent to the address of the account and to no other, works once, for an hour, and signing in still needs the code from the phone. The answer on the screen is the same whether or not the address has an account. Asking changes nothing: the present password works until the link is used. No link is sent to an account whose phone was never connected, or whose access has ended, and no more than three a day to any.
- **Password requests are counted for the owner of the account.** Your account shows when a new password was asked for on the sign-in page, how many times, and how many emails were sent, for 90 days. Admin → People shows the newest count beside each person, to those who may manage that account. No network address is kept with a request, and nothing is kept for an address that has no account.
- **The Security page states the rule on two-step sign-in:** it is required of everybody at every level, without exception. The rule itself is not new.

### Changed

- **Wrong codes end a password sooner:** after 20 wrong codes in 30 days, each typed after the right password, where it was 100. That password then no longer signs in, and a superadmin makes a link for a new one. The 30 days stay: a shorter time would begin the count again sooner and allow more guesses.

## [1.0.107] - 2026-12-31

### Changed

- **The page on which a new person connects their phone says what to do.** It said “Not set up yet” and asked for a password, and nothing told that the QR code and the box for the 6-digit code come after it. It now says that there is no access without it, at any level and without exception, that the phone is connected once for each account, which apps can be used, with links to their makers’ pages, and lists the three steps; the button is “Show the QR code”. Until the phone is connected, that is the only thing on the page. The invitation, its email and Admin → People say it in the same words, and the invitation asks for a first and last name, not an email address. How signing in works has not changed.
- **A link that has expired says so, and what to do.** The email with an invitation, or with a link for a new password, names the day and time until which the link works, and where to ask for a new one. Opened after that, the link leads to a page that says when it expired, that it was used, or that a newer one took its place, and sends the person to the help desk that the instance names.

## [1.0.106] - 2026-12-31

### Added

- **An email when a scan finds something new.** Where email is set up, every superadmin is told which sites have new failures of WCAG 2.1 A or AA (and on how many pages), new items for a person to review, and new third-party content. A failure that comes back after it was fixed counts as new. Scans that run or wait are let finish first, so that a night's scans make one message, for three hours at most; nothing is sent when nothing is new, and no more than 12 messages a day. A message holds numbers and the names of sites only: the addresses of pages are in the app. No score changes.

### Fixed

- **The check on pull requests does not wait for a preview that Netlify did not make.** Netlify makes none when nothing it builds the site from has changed, and reports that as a success. The check waited 15 minutes for it; it now says so at once.

## [1.0.105] - 2026-12-31

### Fixed

- **The picture of an image that the scanner could not read is kept on very long pages too.** A page too long for a picture of the whole of it lost the small pictures of its images, and of its elements with the keyboard's focus, when files were tidied after a scan. Needs review then showed an empty frame. The next scan of such a page takes them again.
- **A site whose robots.txt keeps scans out says so.** A scan that found no page it was allowed to read ended without a reason on the site's screen. It now names robots.txt and says where an admin can allow scans.

## [1.0.104] - 2026-12-31

### Added

- **Scan several pages again, from a pasted list.** A site's Pages screen has a box, for editors and admins, that takes up to 500 page addresses and scans them again as one scan. An address may be whole or only the part after the site's name, with or without its last slash. Only pages the site already has are scanned: any other line is said back and stays in the box.

### Fixed

- **The list of pages holds pages only.** Addresses that scans leave out, because the settings do or because they are a second spelling of a page (with and without its last slash), and addresses that lead to no web page any more filled the list and showed the results of an old scan. They were in no score. They are now left out of a site's Pages screen, its spreadsheet, its record and its evidence, counted in a sentence, and listed under the status "Addresses left out", with no figures. A page that a scan could not read is still listed.

## [1.0.103] - 2026-12-31

### Added

- **Whether a person has reviewed what the screen reader said.** Voicecap records a person's review of each page's transcript. "Read by a screen reader" now says on how many pages that was done and whether an issue stands, the page's own screen says what was decided, and the CSV has a column for it. The reviewer is not named. A review of words that have changed since is not counted. It is never in the score.
- **a11yblick.com describes itself to search engines and AI tools.** Each page carries structured data (schema.org) with its author, the project, and the date it was last changed, the site has an `llms.txt`, and its sitemap gives the date of the last change. The home page’s title and description are short enough to be shown whole in search results.

## [1.0.102] - 2026-12-31

### Changed

- **What a screen reader read is described as the sample it is.** For a large site, Voicecap has NVDA read a sample of the pages. The box "Read by a screen reader" now says how the sample was chosen, as Voicecap's report records it, lists each group of pages with how many were read, and says what a sample cannot show. The CSV marks the other pages "no, not in the sample". For a smaller site, where NVDA read every page on the list that Voicecap was given, the box says that this is not a sample.

## [1.0.101] - 2026-12-30

### Scoring

An AI model from another vendor wrote 62 tests that try to make a score too high. 30 succeeded, each in an unusual situation. These are corrected:

- **A cancelled or failed scan leaves the questions under Needs review as it found them.** Before, what it had seen stayed, and a later pass or scan could build on it.
- **A pass for a group covers exactly the pages that were shown.** If a page has joined the group since, the app asks to load the list again.
- **Third-party content shown on a page needs a person** when only the third engine reports a failure in it, or when a part of its test did not finish.
- **A failure that only the third engine reports, on an element that could not be found again, is put to a person.**
- **A second question about no particular element opens an earlier pass again.**
- **A page left to another scan is read after all when that scan is cancelled**, or the score says that something was left out.
- **A question that stands from an earlier scan counts as waiting** though the newest scan had no answer for its check.
- **A page whose stored result cannot be read whole counts as not read.**
- **A failure marked as a false positive in an older result** no longer gives a pass either. An older result does not say whether an engine had passed the check, so the check is in no figure until the next scan.
- **The command-line score of several pages stays under 100** when a check on one of them did not finish.

The formula is the same.

### Security

- The Security page has a record of these tests. The tests are now part of the app's own (`packages/db/test/score-attempts.test.ts`).

## [1.0.100] - 2026-12-30

### Scoring

- **Marking a failure as a false positive no longer gives a pass that no engine gave.** When every failure of a check was marked in this way, the check counted as passed, even where no engine had passed it anywhere on the page. It is now in no figure, like a check that only a person could settle. Where an engine did pass it elsewhere on the page, it still counts as passed. The formula is the same. The rule applies to results of scans from this version on; an earlier result does not say whether an engine had passed the check (corrected in 1.0.101).

### Changed

- The screen that makes a link to a third-party report now says that the report also lists the pages whose third-party content showed no failure.

### Security

- An AI model from another vendor read the code of version 1.0.95. It ran no tests and tried no attacks. What it pointed at was checked by running the code: one point was a real fault (above), one was unclear wording, and one was already documented. The Security page has the record.

## [1.0.99] - 2026-12-30

### Changed

- **The dotted lines on a score’s chart are numbered and explained.** Each marks the first score after the way of testing or scoring was changed. Below the chart stand the date, the score before and after, what was changed and why, with a link to the formula where it was one. This is on every site’s overview, on the public summary and on each site’s public page, which had no lines until now. No score changes.

## [1.0.98] - 2026-12-30

### Added

- **a11yblick in numbers, on a11yblick.com:** the home page shows the totals of the project’s own installation, with the date and time they were counted. They are brought up to date once a minute while the page is open, without a new build of the site. If the installation does not answer, the last totals stay, with their time.

### Changed

- **The code from the authenticator app is sent as soon as its sixth digit is typed or pasted,** when signing in and when setting up two-step sign-in; no key or button has to be pressed. After a wrong code the message says so, and six empty boxes are ready for the next one. The text below the boxes says beforehand that the code is sent by itself.

## [1.0.97] - 2026-12-30

### Added

- **a11yblick in numbers,** on the sign-in page: how many web pages have been tested, how many checks were made and how many documents the pages link to, with what the tests of the software measured. They are totals for the whole instance: no site is named, and no score or grade is shown. The figures are there only while the public pages are on.

### Changed

- **The code from the authenticator app is typed into six large boxes,** when signing in and when setting up two-step sign-in. The first box is ready to type in as soon as they appear, and again after a wrong code. A code can still be pasted, with or without a space in it.

## [1.0.96] - 2026-12-30

### Added

- **A site that opens with one shared password,** such as Netlify’s “Password protection”, can be scanned. An admin enters the password in the site’s settings, under “Site password”. It is tried before it is saved, sent only to that site, and never shown again. The scanner never has it: the app signs in and gives the scanner what a visitor gets after entering the password. If the password stops working, the scan is paused and says so; the password page is never scored.
- While a password is saved, the public summary shows no picture that a scan took of the site and names none of its files, and none of its pages is on the Proof page. Files on the site’s own address are listed but not graded, because the File Auditor cannot open them.

This is not for sites where each person has a sign-in of their own.

- **“Archived”:** a green chip on every file that is on the organization’s archive server. A superadmin names the archive servers under Admin → System. Each site’s files can be filtered to the archived ones or to the others, their number is on the site’s list and in the table of all sites, and the CSV has a column for it. The chip is on the public summary’s list of files as well. It says where a file is, not whether it is accessible.

## [1.0.95] - 2026-12-30

### Added

- **Files, in the main menu:** one table with the files of every site a person may see: how many each site links to, how many have each grade, how many have none or are not found, and how many were replaced by a better or a worse one. Every number opens the files behind it. Each site’s card leads to its files and their grades as well.
- **Every grade a file has had is kept,** from now on, with the date and its report. A file’s list entry shows the grade before, and its own page the whole history. A file is called replaced only when its server gives another size or date for the same address. When the same file has another score, the list says that it was graded again. A new version under another name is a new file. The CSV has the earlier grade too.
- **“Check this file again now,”** on a file’s own page, for one that has just been replaced. Otherwise each file is looked at every seven days. An auditor does not have the button. Each use is in the audit log.

None of this is in a score, and no grade is on a public page.

### Changed

- “Technical details” is at the foot of each screen for people who are signed in, to make room for “Files” in the menu. For visitors it stays in the menu.

## [1.0.94] - 2026-12-30

### Changed

- **“Download every open issue on every site” is off while a scan is running, paused or waiting,** and says why. The file then always has the finished results of every site, never some from before a scan and some from the middle of one. The server refuses it as well, so a screen left open cannot get round this. Each site’s own downloads are unchanged.

## [1.0.93] - 2026-12-30

### Added

- **An admin can supply a picture for a site,** under its settings, in place of the one each scan takes of its home page. It stands on the list of sites and on the public summary until it is removed, and is said there to be supplied, with the date. Pictures in results and on the Proof page always come from a scan.

### Changed

- **“How this was built” says how files are graded.** The grades for PDF, Word, Excel and PowerPoint files come from the File Accessibility Audit, a second program by the same developer. The page now names it, the open-source programs it uses and the file formats it grades, and repeats that no grade is in the score.
- **The public summary, and each site’s page on it, say what a11yblick is:** an in-house website accessibility tester, for whom it was created, what it shares with Siteimprove’s product, and that its source code is open, with a link to it on GitHub.
- **The public summary says how many tests each engine settled,** such as “85 of 85”, and why that is fewer than the combined number.

### Security

- **The upload of a picture was attacked on a local copy before its release.** The Security page lists what was tried and what was found.

## [1.0.92] - 2026-12-30

### Added

- **Each site on the public summary has a public page of its own,** at `/summary/<short name>`, so that a website can link to its own result. It says where the site stands, shows how its score has changed in a large chart, lists every scan and its result, and explains how the testing is done. The figures are the summary’s own, so the two cannot differ, and nothing more is public than before. The page is read-only. It opens only while the public summary is on and the site is on it; any other name answers as one that does not exist. Site names on the summary lead to it. Changing a site’s short name breaks links to its page, and the settings now say so.

### Changed

- **On the Sites screen, the download of every open issue stands beside “Sort sites by”,** no longer at the top of the page.
- **Site cards are shorter.** The two numbers of third-party content, and whether each is in the score, are always in sight. The sources, the test results and the items open under “Details”.
- **Third-party content has one simple rule.** The list says where the content is on the site, what it is, and what is left to do. What is shown on a page is tested where that is possible. What is only linked is not, because other organizations’ websites are not scanned. What fails, or was not tested, a person fixes or passes by hand. The question whether the organization published an item is gone, and so is the separate field for the author’s address.
- **Every pass of third-party content needs a note** that says why: an e-mail, pasted, or a reason in one’s own words. It is kept for good, with the name and the date. This includes questions under Needs review about something inside third-party content, which are no longer passed many at once.
- **A video no longer counts what fails on YouTube’s own page.** One was listed with 336 failing elements. Of those, 333 were one fault that YouTube repeats on its page. Videos, and documents in an online viewer, are listed for a person to check.

### Scoring

- **A site shows 99.9 at most until its third-party content is fixed or passed.** That is content the site links to or shows that fails the automated test, was not tested, or has a question only a person can answer. A site that stood at 100 with such content now shows 99.9, and its history has an entry that says that the rule was added and the site did not change. Lower scores stay as they are. The calculation is the same, so the formula keeps its number.

### Security

- **The new page was attacked on a local copy before its release.** Nothing that is not on the public summary was found on it, and nothing could be changed through it. Two small points were corrected; the Security page lists them.
- **An address that does not exist no longer writes an error trace to the server’s log.** Anyone could make up addresses and fill the log with them.
- **The public pages answer requests to read, and no others.** A request of another kind, which changed nothing, was answered with the page.

## [1.0.91] - 2026-12-30

### Changed

- **Lists of third-party content begin with the page on the site where the content is.** That page was behind a count in a later column, so that it was hard to tell where a video was. The page now comes first, with its title and address in sight, and then the address on the other service: in the site’s list, the list for all sites, the CSV file and the Word report. In the CSV, the column “address of content published elsewhere” has moved to stand right after the page.

### Fixed

- **The two counts of third-party content on a site’s card can no longer be taken for each other.** One is how many elements fail in content shown on the site’s pages, which is in the score. The other is how many items on other services wait for their authors, which is not. Each now has its own label and says whether it is in the score. The link under the list gives the whole number of items, not how many are left: that remainder could equal the other count, and once did.
- **The results of the automated test on those items add up.** Items with no failure found were left out, so 62 items were given as 26 that fail and 35 not scanned. The third figure is now there, on the site’s card and on the public summary.

## [1.0.90] - 2026-12-29

### Security

- **The email to an account’s owner was attacked and corrected,** the day it was built. The findings are an addendum to the thirteenth security audit.
- **The owner is also told when an authenticator app, a password or backup codes were set for the account.** With a copied session, the password and a code, somebody could set up a phone of their own without a sign-in, and so without an email; and could sign in from the same place later, also without one. The address of an invitation is told when the account is made.
- **An email that the mail service does not take is tried again,** for most of a day. It was sent once, and lost if the service was down at that moment. It is written down in the same step as what it tells of, so a restart loses none, and it has a key by which the service sends it only once.
- **The owner is told when somebody gave the right password from a new network and no right code.** It was in the audit log only. The message waits 15 minutes, and is not sent when the sign-in was finished.
- **A changed password makes every network new again,** so an intruder’s is not a known one afterwards.
- **There is a most for a day:** 10 messages of one kind for one account. The last says so.
- A server time zone that the program does not know no longer stops the emails, nor the CSV files.

## [1.0.89] - 2026-12-29

### Added

- **An email when an account is signed in to from a new network,** one it has not used in 90 days. It goes to the account's owner, says when and from which address, and what to do if it was somebody else. It has no link in it. Only where email is set up.
- **A title for each person,** such as “Chief Information Officer”, typed in the invitation or under Admin → People. The person sees it in place of the name of their level, with what their access opens. It changes nothing they can do, and Admin → People shows both.
- **Wherever an access level does not allow something, the screen says so and where to ask:** a ticket with the help desk, not a message to the web developer. More screens say it now, and every refusal by the server does. Such a notice, and each setting that can be read and not changed, has a color of its own (teal) and a lock.
- **Every CSV file says at its top that it is from a11yblick, the date and time of the download, and where to ask:** a ticket with the help desk, not the web developer. The table begins under an empty line. The file’s name has the date and the time.
- **An installation can use its own words** for the sentence about whom not to contact (`A11YBLICK_HELP_NOTE`) and for the disclaimer at the top of CSV files (`A11YBLICK_CSV_NOTE`), in `deploy/.env`. The usual words are in `a11yblick.config.ts`.

### Changed

- **Every download is the same solid button** with an arrow and the kind of file (CSV or Word). Many were plain links. It stands at the top of every screen that shows results, under the heading.
- **Four new files:** the open issues of one page, the list of scans, the pages of one scan, and the pages that link to one file.

## [1.0.88] - 2026-12-29

### Security

- **Two-step sign-in is required of everyone:** superadmins, admins, editors and auditors. Until now it was required of superadmins and admins, and a superadmin could change that for everyone or for nobody. There is no such setting any more. Until a person has set it up, only their own account page opens.
- **There are 72 hours to set it up.** After that the password alone no longer signs in, and a superadmin makes a link for a new one. Whoever learned the password of an account that nobody had finished setting up could have added a phone of their own, however long afterwards. The 72 hours begin with the invitation accepted, or with the use of such a link. Accounts that exist at the update have 72 hours from then.
- **Setting it up ends every session of that person,** the one it was done in as well, and puts a new one in its place. A copy of the cookie made before that went on working.
- **A password stops working after 100 wrong codes in 30 days,** each typed after the right password. Somebody else then has that password. Superadmins are told.
- **A right password without a code is limited too,** to 40 in 15 minutes for one account from one network. Each costs the server a whole check of the password, and there was no end to them.
- **A screen left open goes to the sign-in page when its session ends.** It went on showing what it showed until something was pressed.
- **The thirteenth security audit,** of sign-in alone. Every screen and every address of the app was tried without a sign-in and with a password only. The same is now a test that runs on every change, and a new screen that opens fails it.

### Added

- **“Set up another phone”** on the account page takes the place of “Turn it off”. The old phone works until the new one has shown a code.
- Admin → People shows who has not set up two-step sign-in yet, and how long they have.

### Changed

- **The public summary shows third-party content by that name, in its purple, and at the top of the site’s card.** Its figures were in a closed line further down, under another name than in the app. They are the same figures as on the site’s card in the app: how many items are on other services, how many fail or could not be scanned, and how many their authors have confirmed.
- **“Back to top” is a block of the accent color with a large arrow, in the bar at the foot of the window,** and so always in sight on a page longer than the window. It stood at the very end of such pages, where it was easily missed. a11yblick.com has it too.
- The notice about review by a person no longer stands at the top of the Sites screen. Each site’s own screens have it, and the foot of every screen says the same in a sentence.
- On a phone, the table of scans on the public summary shows the score beside the date, without scrolling sideways.
- The README describes what was added in the last days, and its pictures show the app as it is now.

## [1.0.87] - 2026-12-29

### Changed

- **The public summary is easier to take in, and has everything it had.** Each site’s card shows its score, what qualifies the score, the change over time and the home page. How the score is made, every scan and its result, the files linked and the content on other services are each one line with the main figures, which opens to the rest. So are the two long explanations at the end. “Open all details” opens everything at once, and a printed copy always has all of it.
- **Every scan and its result, across the whole card.** The table of scores on the public summary was in a narrow column that cut off the scores. It now has the card’s full width, and each row has what gave the score (a full or an incremental scan, or a person’s decision), the web pages, the tests passed, failed and waiting, and the change since the row before. These counts are public with it.
- The notice about review by a person stands once on the public summary, in full, below the cards. The short one above them is gone.

## [1.0.86] - 2026-12-29

### Added

- **The address of every screen says which site it is about.** Each site has a short name, taken from its web address (`https://parks.example.gov/` is `parks`), and its screens stand under it: `/sites/parks/settings` where it was `/sites/4/settings`. One issue, one page and one scan stand under their site too: `/sites/parks/issues/123`. An admin can change the short name in the site’s settings. Addresses with a number still work and lead to the new ones. Scores, notes and records belong to the site’s number, which never changes.

## [1.0.85] - 2026-12-29

### Added

- **“Back to top” at the end of every long page.** It scrolls up slowly, stops when the reader scrolls or presses a key, and goes up at once for a person whose device asks for less motion.

### Fixed

- **A Netlify webhook that another site already has is refused**, unless both sites are built by the same project. Pasted twice, it would have made one site’s Rebuild button rebuild the other site.
- A space stands between “External” and the server’s name in the list of files.
- **The Third-party content page no longer seems to contradict itself.** Its heading said that content from other suppliers has no failure, above a list of items that fail at their own address. It now says which content it means, and how many of the listed items fail.

## [1.0.84] - 2026-12-29

### Changed

- **The Word report on third-party content says where questions go.** It gives the address of this instance and, when the instance names a help desk, asks for a ticket there, for questions and for the author’s answer, and not to contact the web developer. Every table begins a new page.
- **The report explains YouTube’s automatic captions.** When it lists a YouTube video, it says that YouTube may have made the captions by itself, that such captions are not enough until a person has checked them, how to see which kind a video has, and how to correct them.
- **The Word report is easier to use with a screen reader.** Steps are numbered lists, each picture’s description says where the content itself is, and Word opens the file as a current document, not in compatibility mode. A test checks its title, language, headings, picture descriptions, table headings, lists and links.
- **The question about content on other services is plainer.** The column asks “Did this organization publish it?”, and an item without an answer says “Not answered yet” in place of “Nobody has said”. The text above the list says what each answer does.

## [1.0.83] - 2026-12-29

### Added

- **Content on other services waits for its author to confirm it.** A person then passes the item by hand, with the author’s e-mail address and a note of what the author confirmed: both are required. A passed item is no longer tested, counted as waiting or flagged. It is on the site’s record and under Manual approvals. It is the author’s word, not a result of a test, and it changes no score.
- **Each such item has notes of its own.** Every pass adds one, so a later confirmation is one more note, with its date. Notes are permanent: taking a pass back leaves them.
- **The public summary says how many items their authors have confirmed.**
- **The Word report on third-party content has a picture of each item on another service,** taken when the scanner opens it, so that an item too slow to test has one too. E-mail addresses, telephone numbers and form fields are covered in it. The site’s own list shows the same picture.
- **The report tells the author how to check the content, and what to send back:** the supplier’s own guidance first, with links for ArcGIS, Tableau, Power BI, YouTube, Vimeo and Google Docs, then three free extensions for a web browser, then what only a person can check.

### Changed

- **Every CSV file says what it is.** Its last column, “about this file”, has in the first row what the file lists, which rows are still to be fixed or judged, who has to act, and what the score covers, so that a person or an AI assistant given only the file can work with it. A file with nothing in it says so. The other columns stay as they were, but for the list of third-party content, which says who confirmed an item.
- **The automated test of such an item is short again:** 2 minutes at most, once a week, whether or not it succeeds. Its author has to verify the item in any case.

## [1.0.82] - 2026-12-29

### Changed

- **The scans that wait are named in the order they will run,** at the top of the Sites screen, where they stood in the order of the alphabet. The order is the scanner’s own. Among scans that people asked for, the site that has gone longest without one comes first, not the one asked for first.
- **Content on other services is listed whether or not it could be tested,** such as a story map, a dashboard or a video that a site links to or shows. Its author has to be able to find it. Until now the Word report and the list for all sites left out what had no result, and a site’s card gave only the number of items that fail, under a large 0.
  - A site’s card gives the number of items and names the first three, with a link to each, how the site leads to it and its result.
  - An item with no result is said to need a manual check: on the card, in both lists, in the CSV and in the Word report, which also says what to check by hand.
  - The public summary says how many were not scanned.

## [1.0.81] - 2026-12-29

### Scoring

- **Two faults of color that neither engine reports are now found.** The verification of the scores on December 29, 2026, had shown both gaps. Scores can go down, and none can go up. A site shows the effect after its next scan.
  - **A page that sets only one of text color and background color fails 1.4.3.** People who set colors of their own in the browser may not be able to read such a page. The W3C lists it as a failure (F24). It is the second scored check of a11yblick’s own, and it is credited to neither engine. Only certain cases count.
  - **A link that only its color, typeface or spacing tells from its sentence goes to Needs review,** under 1.4.1, when the two colors are close. Both engines accept any other typeface as a visible mark, although two typefaces can look alike, and neither tests a link that a style sheet has made into a box of its own. The page cannot score 100 until a person has answered.
- Tried on 138 pages of 13 sites, with no finding on any.

### Changed

- **The “What this is” card is gone** from the public pages, the shared reports and a11yblick.com. Its words are on the sign-in page, and the pages that explain the scanner say the same at length.
- **The public summary is headed “Automated accessibility scores for your websites”,** not “our”: any organization can install a11yblick.
- **The sign-in page has the look of the public summary:** a block of the accent color that says what a11yblick is, the form in the box beside it, and the three engines below. On a phone the form comes first. The pages for an invitation, a new password and the first setup have the same look.
- **The table “The websites on that date” on the Security page says that it does not change,** and links to today’s scores. It could be read as the current state.
- **Content on other services gets ten minutes to be tested, not two.** Nobody waits for the answer, and a long story map needs more than two minutes on a small server.

### Added

- **One bar at the foot of every window,** in the app, on the sign-in page, on the public pages, in shared reports and on a11yblick.com: the version that runs, the last commit, the status, the changelog, the security audits and the source. It stays in sight while a page scrolls, and its version and status are asked for once a minute. A page left open through an update says so. The links that stood in the old bar and are not in this one are just above it.
- **The formulas are explained.** “Formula 6” beside a score opens a list of every version of the rule that calculates the score: what each says, why it was changed, why the number is shown, and the same results under each. It is on the Technical page and on a11yblick.com. The heading “Scoring rule” on the Security page has a short explanation.
- Two trap pages, one for each of these faults, on the Proof page.
- Both faults are among those planted in real pages for the score verification.

## [1.0.80] - 2026-12-29

### Fixed

- **Content on other services was listed and never tested.** Since 1.0.78 the scanner noted the story maps, dashboards, videos and forms that a site leads to, but its own check for whether it was busy always said yes at the moment it was asked, so the tests did not begin. What was listed is now tested without a new scan of the site. No score is concerned.

## [1.0.79] - 2026-12-29

### Added

- **Score verification,** a page that reports attempts to show that the scores are wrong, and what came of them. Real pages were broken on purpose and scanned, and every kind of fault that was not noticed is listed first. Two free checkers that have no part in a11yblick were run on pages that score 100, and each kind of failure they reported was examined: one was confirmed. Signed in, it also says what the passes that people gave rest on, with a spot check. It is public with the public summary, without the part about people's passes. The faults can be repeated with `node corpus/verification/breakages.ts <address…>`.
- **Security fixes between audits are documented.** The Security page, the README and a11yblick.com list them apart from the red team and blue team audits: each finding, what was done and where it stands. The first entry is the comparison below, with the seven weaknesses found in its first version before release.
- **Shorter summaries of the security audits.** Each audit opens with three short paragraphs, then its findings. Scope, method and the full assessment are folded below them, and are no longer repeated in the README.
- **The scores are compared with the scan ledger once a day.** The ledger could not be changed without it showing, but nothing compared it with the results that the scores are made of: whoever could write to the database could turn a failure into a pass, and no check would have said so. Every stored page result is now compared with the entry its scan wrote. A difference raises an alert, and the public summary says so. "Check every entry now" under Answers for auditors does it at once and names the pages.
- **"Check this score yourself"** on each page's screen: scan the page again now, or open it in WebAIM's WAVE.
- **The public summary gives each site's content on other services** (story maps, dashboards, videos, forms): how many items its pages lead to, how many were tested at their own address and how many fail there. Counts, never which, and not in the score. It also says whether the stored results are what the scans recorded.

## [1.0.78] - 2026-12-29

### Added

- **Content published on another service is tested at its own address.** A story map, a dashboard, a video or a form that a site links to or shows in a frame is listed on the site's Third-party content page and on the page for all sites, in purple, with what fails, the pages that lead to it, and a Word report for its author. Each is opened between scans, about once a week, and the service's robots.txt is obeyed. An editor or an admin can say whether this organization published it; what it did not publish is no longer tested. None of it is in a score or on a public page. Other websites that a site links to are not opened.

### Fixed

- **What loads only when an embedded map, story or dashboard is scrolled was not tested.** The scanner scrolled the page, which moves nothing inside a frame from another address. It now scrolls through each frame and the frames in it, up to a limit, before the tests run. A story map that takes its parts away again once they are scrolled past still shows a scan only what is left in it.

### Scoring

- Pages with embedded content can have failures, or checks for a person, that no scan had reached. Scans are stamped "scanning 2" (`scanning.revision`), so that nothing which goes away with the change is called fixed.

## [1.0.77] - 2026-12-29

### Changed

- **"No scan is running. No Netlify rebuild is running."** is what the top of the Sites screen says when nothing is. As before, it knows of rebuilds that were started from a11yblick.
- **Third-party content issues have a cell of their own,** on each site's card and overview. What fails inside a map, a chart, a video or a form from another address was counted under "Pages with failures", as if the site's own staff could repair it. "Pages with failures", "Elements to fix" and the groups now count only the site's own content and code. The new cell says how many elements fail in third-party content, on how many pages and whose it is, and opens the report about it. A page with both kinds is in both. **No score changes:** visitors meet that content on the page, so it still counts, and the cell says so.
- **The issues list and the reports show what the site can fix, and nothing else, unless asked.** "Whose" on the issues list starts at "The site's own"; third-party content can be chosen, alone or with the rest. "Fix first" and the site's full CSV leave it out too. In the CSV for every site, "whose" names the supplier and says who can fix it.
- **Who can fix third-party content is said in the same words everywhere:** only whoever made or supplies it. It used to say that only the supplier could, which left out a map or a chart that the organization made with a supplier's tool.

### Added

- **A page for third-party content on every site,** opened from the Sites screen: each failure in such content with its page, its site and its supplier, and the content in which no failure was recorded. It can be downloaded (CSV), as can each site's own list.
- **A report on third-party content to attach to an e-mail,** for each site or for one supplier's content: a Word document with each page's address and title, the type of content, its supplier, each issue and what has to change, for an author or the head of a unit who has never seen this app.
- **Third-party content has a color of its own, purple,** apart from red (a failure of the site's own) and amber (a person has to look). A word always stands with it.
- **Scans record each page's title,** with any e-mail address or phone number in it covered.

## [1.0.76] - 2026-12-29

### Fixed

- **Keyboard focus shown around a card was reported as "No visible change".** The scanner looked only at the button or link itself, and a page can draw the outline around the card it sits in. When the element shows no clear change, the scanner now also looks at the box around it that is drawn differently, and the pictures show all of it. An outline around several controls is not counted, because it does not show which of them has the focus. As before, this is evidence for the person who judges, and no score changes.
- **A clear outline around something larger than the picture was called faint,** a long table for example, because the edges outside the picture were counted as missing.

## [1.0.75] - 2026-12-29

### Added

- **The last full scan,** in a line of its own on each site's card and overview, whenever a scan of another kind has completed since. A nightly incremental scan that ran right after a full one left only "incremental" to be seen there; the full scan was on the Scans page alone.

## [1.0.74] - 2026-12-28

### Added

- **What runs now, at the top of the Sites screen:** which sites are being scanned, how far each scan is and how long it has left; which sites are being rebuilt, and for how long already; and what waits or is paused. It changes by itself while the screen is open. Rebuilds are those started from a11yblick. An editor sees the sites they were given.

### Fixed

- **A scan of chosen pages beside a full scan of the same site** was missing from the live status, which knew only the full scan.
- **The lists in the filters** were written anew, with the same values, every two seconds while a scan ran.
- **A wrong sentence in the eleventh security audit.** It said that the sign-in limit for each network address is lost at a restart. That limit is stored and survives one. The correction stands with the audit, whose own text is unchanged.
- **The install guide** says what to do when another proxy stands in front of Nginx.

## [1.0.73] - 2026-12-28

### Added

- **When a site was last published,** on the overview of every site that can be rebuilt from here, whoever started that build. The date comes from Netlify, which does not give it for every project; where it does not, the overview says so.

## [1.0.72] - 2026-12-28

### Changed

- **At most two scans run at once, of every kind together.** Until now lists of pages had places of their own beside the site scans, so that four could run, and more on a server that reads more pages at once. Any others wait in the queue and start by themselves.
- **At most two rebuilds run at once, over all sites.** Until now each site's was started as soon as it was asked for. Any others wait, in the order asked, and can be cancelled while they wait. A rebuild asked for while its site is being scanned now waits instead of being refused.
- **A waiting scan that somebody else, or the schedule, also asked for** can be cancelled by an admin only.

### Added

- **How full the queue is, on every site's overview.** One person may have ten scans and ten rebuilds waiting. Then a box says that the queue is full and to come back when some have run, and it goes when there is room. A scheduled scan is never refused.
- **One scanner for one database.** A second one that is started by mistake waits and scans nothing, and a backup is not restored while a scanner is still alive.
- **A limit on asking:** sixty requests a minute for each person, for scans, rebuilds and cancelling together.
- **The twelfth security audit,** of the scan and rebuild buttons, the queue and the scanner. Two high findings, both corrected or reduced in this release.

### Fixed

- **A site can no longer stop the whole scanner.** A small, malicious sitemap could bring the scanner down again and again, and every other site's scan with it. Such lists are now read only as far as the sitemap standard goes, and a scan that brings the scanner down five times in a row, or twenty times in all, is ended, with an alert.
- **A site can no longer hold a place for weeks.** Ten pages in a row that never finish pause the scan, with an alert. A scan that has been at work for twelve hours gives its place to those who wait and goes on after them, where it stopped.
- **More than two scans left by a crash or a restored backup** no longer block each other: two go on and the others wait.
- **A scan never starts while its site is being rebuilt,** and a rebuild no longer starts for someone who has since lost the right to ask for it.
- **A rebuild that Netlify started but answered badly keeps its place,** so that a third cannot start beside it. One that was cut off before Netlify was asked waits again instead of being lost.
- **Cancelling cancels the scan that was on the screen,** not one that has taken its place since, and opens no further page.
- **A slow answer from Netlify no longer slows the screens,** and the same button pressed many times no longer fills the audit log.
- **A scan from the command line that was cut off** is marked as failed; it was called completed.
- **A scan that starts and the request it answers are written together,** so that a crash between the two cannot start the scan twice.
- **Whoever has waited six hours goes first,** so that nobody is kept waiting by others who ask again and again.
- **The red button keeps its contrast under the mouse.** Its label fell to 4.4:1, just below the 4.5:1 that WCAG AA asks for.

## [1.0.71] - 2026-12-28

### Changed

- **Files are marked “Local” or “External”.** “Local” takes the place of “Ours”, which did not say whose. It means that the file is on the organization’s own servers. The filter, the public summary, the settings and Admin → System (“Local file servers”) use the same word, and the column in the files CSV is now “local or external”.

### Added

- **What “Local” and “External” mean, on the word itself.** Pointing at the word, reaching it with the Tab key or tapping it opens a short explanation: whether the server is controlled by the organization, which is named, or not. The Esc key closes it.

## [1.0.70] - 2026-12-28

### Added

- **Who has access, in one table.** Admin → People opens with every account: name, email address, level, sites, days of access left, last sign-in, and a Revoke button in the row that asks once more. Above it stand the number of people at each level, how many end within 7 days, and how many are revoked or ended. A revoked account can be restored there.
- **Access that ends by itself.** An editor’s or an auditor’s access ends 30 days after they accept the invitation. A superadmin can choose from 3 to 365 days, or no end. At the end an open session stops and the account signs nobody in; the account and the record of what it did stay, and the access can be renewed. The person sees a notice during the last 7 days. Admins and superadmins have no end date. Accounts that already exist have none until one is set.
- **Admins manage editors and auditors:** they invite them, change one into the other, set an editor’s sites, and revoke or restore their access, after giving their password and code again. Only a superadmin can invite, change or remove an admin or a superadmin, reset a password, turn off somebody’s two-step sign-in, lift a sign-in lock, or choose how long access lasts.

## [1.0.69] - 2026-12-28

### Added

- **The Sites page can be sorted.** A “Sort sites by” list above the sites offers name (A to Z, or Z to A), most recently scanned, longest since a scan, highest score and lowest score. It starts with name, A to Z. The choice is kept in the page’s address. Sites without a score, or never scanned, stand last in the orders by score or by scan.
- **a11yblick.com: how it compares.** A new page sets a11yblick beside five similar products, with each statement about them linked to its maker’s own pages.
- **a11yblick.com: recent audits, linked files, access levels and plans.** The front page now shows the newest security audits in numbers, how linked files are listed and graded outside the score, and what each of the four access levels can do. It also says that audits of content quality and of performance are planned, and that neither is built yet.

## [1.0.68] - 2026-12-28

### Added

- **A choice of scan after a rebuild.** Beside the Rebuild button a dropdown offers “Rebuild, then scan what changed” or “Rebuild, then full scan”. A full scan is the one to choose after a change to something every page shares, such as the header or footer. Until now a rebuild was always followed by an incremental scan.
- **The Sites page shows a rebuild while it lasts.** The strip at the foot of a site’s card, which shows a scan and its progress, shows the rebuild before it: that the site is being rebuilt on Netlify, for how long already, and which scan follows. It changes to the scan by itself. The site’s Scans page shows it too, and so does the overview for people who may not start a rebuild.

## [1.0.67] - 2026-12-28

### Added

- **A Netlify badge beside the rebuild button.** On a site with a webhook, the overview shows the state of its newest build on Netlify, whoever started it: published, rebuilding, failed or canceled. It is read again every five seconds. While a rebuild started here lasts, a blue box below shows a moving bar and the time so far. The button now reads “Rebuild, then scan what changed”.
- **A site’s Netlify project ID can be saved before its webhook,** and stays when the webhook is removed. Where none is saved, the form looks for it on Netlify by the site’s address and fills it in; it is saved only with the form. Netlify does not tell it for every project, and then the field stays empty. It is not looked for where a site is only a part of an address, because the answer could be another site’s project, nor for a site on an internal network.

### Changed

- **A saved webhook shows as a row of dots** in the site’s settings. It is still never sent to the browser. The instructions name Netlify’s new screens.

### Fixed

- **Browsers no longer fill the webhook and project ID fields with the reader’s own email address and password.** The webhook’s field was a password field, which browsers fill in by themselves.

## [1.0.66] - 2026-12-28

### Added

- **Rebuild a site, then scan it.** Some sites show new content only after they are rebuilt. When a superadmin has entered a Netlify build hook and the project ID in a site’s settings, admins have a button on its overview, “Rebuild the site, then scan what changed”. a11yblick waits until Netlify reports that the new version is live, then requests an incremental scan. If the build fails, nothing is scanned, and the overview says why, that the site remains as it was and new content is not live yet, and gives a message to copy into a help desk ticket. The webhook’s address is a secret: it is never shown again, and the scanner cannot read it.

- **The public summary names each site’s files,** and each name opens the file: the first few on the site’s card, and the whole list one click away. Once your own file servers are named, it says how many files are ours and how many are external. Grades are not shown there. **A setting of each site, “Show detailed file information on public summary”, turns this off,** as for an intranet: then only the numbers are public. It is on unless somebody turns it off.

### Changed

- **The public summary follows the sites as they change.** An open page checks for new figures every 5 seconds, and has a button to pause that. A new score, from a scan or from a person’s decision, shows within about 10 seconds. Until now it could take a minute and a half.

- **Only an admin or a superadmin can change a site’s settings.** Which pages are scanned, and when, can move a score.
- **Only an admin or a superadmin can start a full scan.** Editors still scan what changed, once the whole site has been scanned, and single pages. Auditors start nothing, as before.
- **Only an admin or a superadmin can acknowledge an issue or mark it a false positive,** which takes a failure out of the score. Editors still pass or fail items under Needs review, write notes, and download and share reports.
- **An editor can change or take back only their own verdicts.** An admin can change anybody’s, and only an admin can take back all passes of a kind at once.
- **Only a superadmin can name the organization’s file servers or enter a site’s webhook,** and deleting a site asks for the superadmin’s password again.
- Where a person’s access level does not allow something, the screen says which level is needed and to file a ticket with the help desk asking for it. Editors and auditors can read a site’s settings, with every field disabled.
- **An auditor can read every site, print and download every report, and read “Answers for auditors” with the scan ledger.** Until now an auditor read only the sites they were given, and downloaded nothing. An auditor still cannot change or start anything: no scan, rebuild, setting, verdict, note or shared link. The audit log, the list of people and the System screen stay with admins.

## [1.0.65] - 2026-12-28

### Added

- **Files on another organization’s server are marked “External”.** An admin names the servers that hold the organization’s own files (Admin, System). A file on any other server, apart from the addresses of the monitored sites, is marked with a red dot, the word and the name of its server; the organization’s own have a green dot and “Ours”. External files have their own filter, figure and column in the CSV, and are counted apart on the Sites screen and the site’s overview. They stay in the list, because visitors reach them from the site’s pages. Nothing changes about scans, grades or scores.

## [1.0.64] - 2026-12-28

### Fixed

- A site whose pages were all read and link to no file says so on its Files page (for example “0 files linked from the 7 pages read”). It said “No linked files recorded yet”, as if nobody had looked. A site that has not been read for files since files are counted says “Not counted yet. The next full scan counts them.”

### Changed

- The text of the security page on a11yblick.com stands in two columns, as in the app, so that the page is shorter.

## [1.0.63] - 2026-12-28

This version carries the fixes of the eleventh red team and blue team audit.

### Added

- **Two-step sign-in is required of superadmins and admins.** Someone it is required of who has not set it up reaches only their account screen until they have. A superadmin decides under Admin → People whether it is required of admins, of everyone or of nobody, and sees there who has not set it up.
- **The public summary says what a score does not cover.** It names, by number, the parts a site's settings limit scans to, the addresses past a scan's limits, and those that the site's robots.txt keeps scanners from. It says when no scan of the whole site has been completed.
- The README shows the list of files and their grades, and Needs review.

### Changed

- **Every sentence beside a score that depends on data is made in one place and tested,** the reason a score is lower than both engines' included.
- A long list of files downloads without filling the server's memory, whatever its length.

### Fixed

- "Every web page in scope was read" could be said of a site with pages past its limits, or whose settings limit scans to some parts.
- A site that had been read could be said to have had no page read.
- One site's many files could keep another site's from being graded. Sites now take turns.
- A grade could be kept for a file that had been replaced while it was graded.
- A file could be called "not found" when its server answered the short question about it with a web page, or not at all.
- The size of a file could be that of a packed copy.
- The number of files could be given as complete when a page had not been read or had more links than are read.
- Text cut off at the right edge was missed on pages where both the page and its body cut it.
- A file was listed as visibly linked when a closed button that opens another part stood just before the hidden part it was in, and as hidden in a fold without a title of its own.

### Security

- A restore no longer lets a sign-in code work again that was used, replaced or withdrawn since the backup, and names the people whose older password or phone is back.
- The session cookie is bound to the app's own host (`__Host-`).
- The access token for the File Auditor is sent only with the address of a file that a scan could have found, never with a bare network number or a local name.
- Failed second steps from one IPv6 network are written to the audit log once in 15 minutes, not once for each address.

### Scoring

- No formula changes. A site with addresses past the limits of a scan, or without a completed scan of the whole site, shows 99.9 at most where it could show 100. No site had either on the day of release.

## [1.0.62] - 2026-12-28

### Added

- **The Files page updates itself** every 5 seconds while a scan is under way or files are being checked or graded, says how many are still to be graded, and stops when nothing is left. A button pauses it.

### Changed

- **Security page:** an audit's assessment is running text in two columns in place of boxes, dated once at its top. The notice about review by a person stands beside the text on the websites' scores.
- **Security page:** each audit's summary now says how the app was protected on that date: by the way it is built, by what was found and by what was done about it. This takes the place of the answer on whether it was "enterprise-grade".
- On the Files page, "About this file" stands clear of the page's address.

## [1.0.61] - 2026-12-28

### Added

- **Each file has a grade, and the grade opens the full report.** Where the instance names a File Accessibility Audit site (`A11YBLICK_FILE_AUDIT_URL`), it grades every file that a page visibly links to. The Files page shows the grade, worst first, and a click opens the report that says what was found in that file. Each row also names a page the file is on.
- **The number of files stands beside the score** on the Sites screen, each site's overview and the public summary. On the public summary it is a count only.
- **Each site's address stands under its name** on every screen of the site, and opens the website in a new tab.

Files and their grades are not in the score, and no score changes with this version.

### Changed

- **A file linked under a tab, or in a section or menu that a visitor can open, is on the main list.** Version 1.0.60 listed it apart, as linked from a hidden part of the page. A site's next scan corrects its list.
- **"Read by a screen reader" lists the pages that are not in Voicecap's report,** and says why there can be some.
- **A site's menu bar stays on one line at any window width.** Overview, Issues, Needs review, Pages, Files, Check a page and Settings stand in it. "More results" and "Records" are menus that hold the rest. On a narrow screen the whole bar is one menu.

## [1.0.60] - 2026-12-28

### Added

- **Each site has a Files page:** the PDF, Word, Excel and PowerPoint files its pages visibly link to, with every page that links to each, the date and size the file's server gives, and the files that are not found where their links lead. It can be sorted, searched and downloaded (CSV). Taking a link off a page takes the file off the list at the next scan of that page, even if the file stays on the server. A file linked only from a hidden part of a page, such as a closed section, is listed apart. The list fills as pages are scanned, incremental scans included.

Files are not in the score, and no score changes with this version. Their accessibility is not tested yet; grades come in a later version.

## [1.0.59] - 2026-12-28

### Fixed

- **A very long page is tested to the end.** On a page 185,000 pixels tall, each picture the scanner took of a part outside the window made the browser put the whole page together again: 28 seconds a picture on a Mac, and longer on the server. The time ran out, so images were left unread, the narrow window check did not finish and the page had no picture, and a person was asked about each at every scan. On a page taller than 50,000 pixels those pictures are now taken inside the window. That page takes 32 seconds in place of 175, and has none of those questions left.

### Scoring

- On such a page, checks that waited for a person only because the time ran out are now decided or no longer asked. Pages of 50,000 pixels or less are read as before.

## [1.0.58] - 2026-12-28

### Fixed

- **A menu's contrast is measured where its words are.** For a menu or a field with an icon drawn in it, the scanner could measure the icon beside the words and show a ratio far too low: 1.3 to 1 for white words on near-black, which are 19.8 to 1. The measurement is shown to the person who judges the question. It is never a result, and no score was changed by it.

## [1.0.57] - 2026-12-27

### Added

- **What does not fit a narrow window is put to a person** (WCAG 1.4.10, Reflow). Each page is narrowed to 320 pixels, which is what enlarging it to 400% does, and each element that is then wider goes to Needs review, with a picture of it at that width. No engine tests this. A data table, a map or a diagram may be wide, so it never fails a page: a person decides.
- **"Scan this page again" stands in words** under each page's address in Needs review and in a site's list of pages. In Needs review there was no such button; in the list it was a round arrow without a word. When the scan ends, Needs review keeps its rows in place and offers the new result.

### Changed

- **A site's list of pages shows one moment.** While a scan ran, a page's open issues and questions were already the new ones, beside a status and a figure from the last completed scan. The whole row now changes when the scan ends.

### Scoring

- An element wider than a narrow window waits for a person under 1.4.10. Until it is judged, the check counts as not yet passed, so a page or a site that has one scores lower than before. Once it is judged a pass the check is in no figure, because no engine can pass it. Nothing is counted as a pass or a failure of 1.4.10.

## [1.0.56] - 2026-12-27

### Changed

- **Every scan of a site takes a new picture of its home page, full or partial.** Until now a nightly scan that found the home page unchanged, and a scan of one page or a few, left the old picture in place. No test result or score is affected.
- **The public summary shows each site's home page at a readable size**, under its score. It was a small thumbnail in the corner of the card.
- **The public summary opens as audit.icjia.app and accessibility.icjia.app do**: a title of the same size and lettering, in a block of the same proportions.

### Fixed

- **Cancelling a scan while its home page picture was being taken did not cancel it.** It ended as completed, and the score moved. The picture is now taken after a scan has ended, and a cancellation is looked for once more before the end. Nobody waits for the picture any more, also where a site asks for a pause between pages.
- **A home page that an admin set aside is not opened for its picture,** and no scan opens a home page twice for it. A home page that does not answer is given up after 30 seconds.
- **The site's own content is no longer called a third party's** when it stands in a frame that the engines cannot look into. Where one frame is inside another, the innermost says whose content it is.
- **The figures about embedded content stay those of the last completed scan** while another is running or after one is cancelled. Until now they could change before the score did. All of a site's figures on the public summary are read at one moment.
- **The public summary could give one reason for tests that an engine failed and the score leaves out, where several held together,** or say that a report waits for a person who had already judged it.
- **A new home page picture was dropped when the page's larger picture, for the reports, could not be taken.** Each is now kept without the other.

## [1.0.55] - 2026-12-27

### Added

- **Third-party embeds with issues are named as such.** A site's overview and its card on the public summary say how many failed or waiting tests are only inside content embedded from another address, such as a map, a chart or a video. The issue list says whose such an issue is, and can show those alone. They still count in the score, because visitors meet them on the page. The public summary gives the numbers and no supplier's name.

### Changed

- **The State of Illinois' Tableau server is shown as Tableau** in place of its address alone.

## [1.0.54] - 2026-12-27

### Added

- **The public summary shows how many tests wait for a person,** beside those passed and failed, and works the score out in words. Until now a site could show 100.0 for each engine and 99.9 for itself, with no figure that explained the difference. The card now also says why a score is lower than both engines' own.
- **A site's card gives the day the way of scoring changed,** where it did, and says that earlier scores are not shown.

### Fixed

- **The chart on the public summary ends at the score as it is now.** It ended at the last scan, so after a person's decision a card could say 100.0 and its chart "Now 91.1".
- **The reason why an engine's failures are not in the score is the real one, with its number.** The card gave the same two reasons for every site, and left out the published list of cases that the W3C's own rule passes, which was the reason for one of the sites.
- **A chart whose first and last score are of one day gives the hours.**

### Changed

- **The public summary is headed "Automated accessibility scores for our websites"** in place of the question "How accessible are our websites?", which a score of automated tests cannot answer. Several sentences below it are more exact.

## [1.0.53] - 2026-12-27

### Security

- **A ninth red team and blue team audit,** of two-step sign-in, passwords, sessions, the off-site copies and the new group passes. Nobody got in without an account, and nobody got past the second step where it was on. The findings are on the Security page.
- **Before other people's accounts are changed, a superadmin types the password again,** with a code where two-step sign-in is on. It holds for ten minutes. A stolen session alone can no longer invite someone, make a link for a new password, change a role or turn off someone's two-step sign-in.
- **A request held open no longer keeps rights that have ended.** A superadmin who had been removed could finish a request begun before, and give themselves the role back.
- **Ending all of a person's sessions also ends the unused links they made:** invitations, and links for a new password.
- **A password change that was under way no longer undoes a new password chosen by link.**
- **Changing your password asks for a code** when two-step sign-in is on.
- **A right password without a code is in the audit log,** so that a password that has become known can be noticed.

### Fixed

- **A pass for one item covers what the person saw.** If a scan has found something else there since, or somebody else has judged it, the pass is refused and the list is loaded again.
- **A pass for a closed part of a page also ends when the part's own styles, the target of a label or the end of a long text changes.** A page that could not be searched for such parts is asked about again at each scan.

## [1.0.52] - 2026-12-27

### Added

- **Parts of a page that no engine can look into are put to a person.** A script can close a part of a page, as chat boxes and other add-ons sometimes do. Alfa, axe-core and IBM's engine cannot read it, so a fault in it was not reported and the page could show 100. Each such part is now a question in Needs review, and the check counts as not yet passed until someone has answered it. A pass covers what was in the part that day: when a later scan finds something else in it, the question is open again. **Scores can go down** for a site that has such parts. This closes finding 14 of the sixth audit.

### Changed

- **The small picture of a site's home page shows what a visitor sees, with nothing covered.** Pictures in the reports still have form contents, email addresses and phone numbers covered.

### Fixed

- **A home page picture could lack an image that was on the page.** It was taken before the browser had painted the image. It is now taken last, once its images can be drawn, and until two in a row are the same. No test result was affected.

## [1.0.51] - 2026-12-27

### Added

- **A page that says how this was built,** in the app and on a11yblick.com. It names who made each part, what a11yblick shares with Siteimprove and what it does not, what is not covered, how to check the results without relying on a11yblick, how the software itself is tested, what it means that there is one maintainer, and that an AI coding assistant helped to write the software.

### Changed

- **"No AI is used" now says for what:** no AI is used to test pages or to decide results.

## [1.0.50] - 2026-12-27

### Added

- **Images the scanner could not read can be passed together.** Needs review shows them side by side, each as it looked on its page with the text around it. A person records a failure for any that holds details the page does not have, and passes the rest with one button, under their name. The pass covers exactly the images shown, and can be taken back. An image without a picture is judged by itself. A scan made with this version takes the pictures, so the grid is empty until then.

### Changed

- **The scanner has more time to read the images on a page:** six minutes in place of two, for up to 200 images in place of 40. On a page with some 40 photographs it had run out of time, and asked a person about 30 of them. The time to read images is no longer taken from the five minutes a page has for everything else.

### Scoring

- No rule changes. A page whose images can now all be read has fewer questions open, and may count one more check as passed. One in which the scanner now finds an image full of text has a new question.

## [1.0.49] - 2026-12-27

### Changed

- **The public summary opens with its question,** "How accessible are our websites?". The "What this is" box, which stood above it, is now part of the text below.
- **The explanations on the public summary are set in two columns,** with less empty space, and each site card has its address under its name.
- The pictures in the README and on a11yblick.com show the app as it is now, with new ones of the sign-in page and Manual approvals. The overview on a11yblick.com is that of a real site, audit.icjia.app. `scripts/readme-screens.ts` makes the others, from invented sites.

### Fixed

- A space was missing before "See which" where a score says that parts of the address are left out.

## [1.0.48] - 2026-12-27

### Added

- **Two-step sign-in.** After the password, a11yblick can ask for a 6-digit code from a free authenticator app on the person's phone, such as Google Authenticator. No text message is sent and no outside service is used. Each person turns it on under **Your account**, by scanning a QR code; it counts only once a first code has been typed in, and it then signs out that person's other sessions. A superadmin without it is reminded on every screen. It is not compulsory.
  - Ten backup codes are given when it is turned on, for a lost phone. Each works once, and they are kept only as hashes.
  - No code works twice. Wrong codes count as wrong passwords do, and lead to the same lock.
  - A superadmin can turn it off for somebody else who has lost both the phone and the backup codes (Admin → People), and `a11yblick admin two-step-off --email …` does so on the server. Both are in the audit log, and both end that person's sessions.
  - **Admin → People** and `a11yblick doctor` say who has it.
- **A forgotten password can be reset.** A superadmin makes a link under **Admin → People**, with which that person chooses a new password. It works once, for a day, signs them out everywhere, and does not turn off two-step sign-in. `a11yblick admin reset-password --email …` prints one on the server, for when no superadmin can sign in.

- **A help desk in place of a person.** When the server's settings name one (`A11YBLICK_HELP_NAME`), every screen says to file a ticket with it for access, questions, concerns and bugs. No person's name or email address is then given as a contact on the public summary, in its data, or in an invitation.

### Changed

- **The "What this is" box names the engines, and is shorter:** Alfa by Siteimprove, axe-core by Deque, which also runs the accessibility checks in Google Lighthouse, and IBM's Equal Access checker as the third. It stands on the sign-in page, the public pages and a11yblick.com.

### Fixed

- The People screen, the sign-in page and the runbook said that a forgotten password is reset by a new invitation to the same address. The app refuses such an invitation, so there was no way to do it.
- Too many wrong tries at the current password said that the password could be changed again "in 15 minutes", whatever the setting. The message now reads the setting.

## [1.0.47] - 2026-12-27

### Added

- **Manual approvals, a new screen for each site.** It lists everything a person approved: questions judged a pass, and reported failures marked as false positives. Each row is one decision, with who made it, the date and time, how it was given, the reason where there is one, and every element it covers. Approvals that a later scan ended are listed too. Anyone who may see the site can read it, an auditor's login included. Those who may change the site can download it.
- **One pass for a group that only the third engine asks about.** A list of 100 news items is no longer 100 questions to answer one at a time. It is offered only for questions that depend on how an element is built and not on what it says. If a completed scan finds one built differently, it is asked again.

### Changed

- **Checks waiting for a person have a cell of their own on the site cards,** beside the pages with failures, in place of a line of small text under the score. The number opens Needs review.
- **A site card no longer says "No failures found".** Beside checks that wait for a person it read as if nothing were left to do. For the same reason, a 0 under "Pages with failures" is green only when nothing waits, and other screens now say that it is the automated tests that record no failure.
- **A scan under way stands out.** While a site is being scanned, its scan strip is blue with a bright edge, on the site cards, the overview and the Scans screen.
- **Every security audit has a summary of its own,** the first five included, which had none: what was found, what was fixed, what was accepted or is still open, whether the whole app was enterprise-grade on that date, what could honestly be recorded about the websites from it, and what is unusual in it. In the app, each audit also shows the score every site had at that time, to people who may see the site. Those of earlier audits were written on December 27, 2026, from their records, and say so.
- **The Security page is shorter and says what belongs to what.** Each audit is one frame, with its summary first and then its findings one by one, in two columns where there is room. Every card and both parts carry the audit's name and the date and time its fixes were committed. The README and a11yblick.com give that time as well.

## [1.0.46] - 2026-12-27

### Added

- **A weekly copy of the backups in a second place.** Every Sunday the web app sends the newest nightly backup to a DigitalOcean Spaces bucket, so that the loss of the server is not the loss of its records. It is encrypted on the server with a key the storage service never has, and it counts only after it has been read back and compared with what was sent. The newest of 12 weeks and the first of 12 months are kept. It is off until `./deploy/offsite.sh` has set it up; `docs/operations.md`, section 2, says how.
- **"Send a copy now"** on the Status page, for superadmins, for a day on which many notes were written or items judged.
- **`a11yblick offsite list` and `offsite get`** show what is there and bring a copy back, ready to restore.
- **The Status page, `/health`, `doctor` and the alerts say how the copy stands,** where one is set up. Late means more than 8 days old.

### Security

- `deploy/offsite.sh` makes `deploy/.env` readable by its owner only.

## [1.0.45] - 2026-12-27

### Scoring

**The score now shows how much is still waiting for a person (formula 6).** Most scores change with this release, although no site did.

- **What changed.** The score is the share of all checks that is confirmed as passed: checks passed, divided by checks passed, failed and waiting for a person. Until now, checks that wait were left out, and only kept the score from 100.
- **Why.** Sites with one open question and sites with thousands all showed 99.9. The number said that something was left, and not how much.
- **What did not change.** What waits is still not a failure and is never reported as one. 100 still means that nothing is left to do, and a site at 100 stays there. The engines' own figures, the findings and the failures are the same.
- **What you will see.** Beside the score stands the number of checks that wait, with a link to them. The score rises as they are settled as passed, with no new scan.
- **In the history.** Each site with a score gets one entry, in its history and in the ledger, that says the rule changed and not the site. Each ledger entry of a score from now on also holds how many checks waited and what kept the score from 100, so the score can be worked out again from the entry alone. The trend on the site cards and on the public summary begins at that entry, so that the step is not read as the site getting worse. The full history keeps every earlier figure as it was given.

### Added

- **A bar at the end of every screen** of the app: the version, the date and time of the last commit it was built from, whether everything is working, and links to the changelog, the security audits and the source on GitHub.
- **The Status page breaks the last 24 hours down by kind of scan:** full, incremental and chosen pages, each with how many completed, failed and were cancelled, and the pages read. Admins also see which sites were added and deleted.
- **The nightly backup and the disk are on the public Status page,** each as one word. A late backup or a disk that is nearly full makes the whole "Degraded", there and in the header.
- **"Settled by a person" is a state of its own** in the success criteria table, its downloads and the engines screen: checks that no engine could pass or fail and a person judged a pass. They are in no figure, and no longer stand among those that wait.
- **An item that a scan opens again says who had passed it,** when, and which scan found something that differs.
- **`/health` is made for an uptime monitor.** It says `ok`, `degraded` or `down`, and names what is wrong. How to set a monitor up is in `docs/operations.md`, section 10.

### Changed

- **`/health` no longer answers `{"ok":true}`.** A monitor or script that looks for those words must look for `"status":"ok"`. The HTTP codes are as they were: 200, or 503 when the database cannot be read.
- **A pass for many covers exactly what you were shown.** If the list has changed since the page was opened, the pass is refused and the page asks to be loaded again.
- **"Pages read" counts pages that both engines tested.** Until now it also counted pages that were tried and could not be read.

### Fixed

- **A change of the rule is no longer called a reviewer's decision** in the answers for auditors and on the evidence page.
- **The overview's list of steps that were not the site changing** always shows changes of the engines, the rule map or the formula, however many decisions people have made since.
- **The faults found by the eighth security audit,** listed with what was done in the README and on the Security page. Chief among them: the change of the rule could have been shown as a change of a site, in three cases; a group pass could stand although a later scan spoke against it; a scan still running could move a score; and a backup folder that cannot be read would have been reported as an outage.
- **`/health` answered 404 to a `HEAD` request,** which some uptime monitors send. They would have reported a working app as down.

## [1.0.44] - 2026-12-27

### Added

- **Needs review is grouped by question.** One row for each question says how many elements and pages wait, and opens them many at once, where that is offered, or one by one.
- **Keyboard focus can be passed for many elements at once.** One button passes every element whose pictures show a clear change with keyboard focus. Those of which no picture was taken are grouped by how they are built, each group with what was seen of others built the same way, and are passed a group at a time. Elements with no visible change, a faint one or one that is blocked out in the pictures are still judged one at a time. Every item keeps who and when, a later scan that sees less asks again, and all can be taken back at once. No score changes by itself.

## [1.0.43] - 2026-12-27

### Changed

- **A running scan says which kind it is.** "Full scan: every page" or "Incremental scan: only what changed" stands above the progress bar, on the list of sites, a site's overview and its scans. While a scan runs, the one before it is called "Last completed scan, before this one".
- **The two scan buttons name their kind:** "Scan now (full)" and "Only what changed (incremental)".

### Fixed

- **What an incremental scan reads is said correctly.** The overview, the settings and the editors' guide said it also reads every page with open issues. It does not: it reads new pages, pages whose content changed, pages the last scan could not read and pages whose last result is older than the site's limit. A change made only in a shared header or footer needs a full scan. The scans themselves have not changed, and no score changes.
- **The downloaded file of what needs review names the right engine.** Under "what the engines said", what IBM's engine reported was credited to Alfa. The screens named it correctly.

## [1.0.42] - 2026-12-26

### Security

The seventh security audit: no critical or high findings, five medium, six low and four informational. Each is described, with what was done, under Security in the README and in the app. No score changes.

- **Pictures cover what moves.** Animations are stopped before form fields, email addresses and phone numbers are covered, so that none of them stands beside its cover in the picture. If something could still be moving and there is anything to cover, there is no picture. A box that is cut off no longer counts as hiding what is behind it, and with more than five boxes in front of a page everything is covered.
- **Notes stay with what they are about.** A note is tied to the problem or the page itself and no longer to a number that could be given again after a restore. The writer's address stands beside the name. Unseen characters that turn the direction of text are left out.
- **Notes are missed when they are taken away.** The check compares them with the audit log and looks for the database rules that protect them. The site's report says when notes carry the site's number or address and are not shown.
- **One account can add 120 notes in an hour and 500 in 24 hours** (`accounts.notesPerHour`, `accounts.notesPerDay`), so that a script cannot fill the disk with notes nobody can delete.
- **A restore** compares the two records of notes at every note they share, says when any could not be carried over or had been changed before it, and refuses to run while the accounts database is in use (`--force` overrides).
- **A shared report** is put together for a few readers of each link at a time. A flood of requests is asked to come back.
- **The button that closes a box** is pressed only in a box that is in front of the page.

### Changed

- **The checks on GitHub run side by side.** The tests, the W3C test cases, the recorded pages, the scan of the app's own screens and the trap pages each have a machine of their own, and one last step reads all the results and decides. Every check still runs, at the same pace on its machine as before. A part that fails, is stopped or leaves no result fails the whole. `pnpm gates` still runs everything on one computer.

## [1.0.41] - 2026-12-26

### Changed

- **The site, record and page screens are worked out faster, and so is the list of a site's scans.** Four indexes in the scan database: a page's newest result is found without sorting all of them, what a person judged a pass without reading every question of the site, a scan's score without reading the whole history, and a site's last completed scan without sorting its scans. The first takes the place of an older index. No score, record or wording changes.
- **Settling a score reads the site's results once.** When a scan ends, a failure is marked a false positive or a question is judged, the score is worked out and written into the history and the ledger. The same results were read up to five times for that, and while a person's decision was being recorded no other change could be saved. The scores, the history and the ledger entries are the same as before.
- **The record, the evidence page, a site's page and an issue's page open faster.** Each figure on them was worked out from its own reading of all the site's pages; now the figures of one screen share what was read, and are all of the same moment. Nothing is kept from one request to the next, and no score, count, list or wording changes.
- **Long downloads are quicker, and hold up others less.** The Needs review file and the files of issues and their elements put a long list in order once, instead of again for every 500 rows. On an invented site of 5,000 pages with 24,745 different elements to review, the file was ready in 0.4 seconds instead of 33; the file of an issue on 89,100 elements, in 0.4 seconds instead of 6. Every row, its order and its wording are as before.
- **Downloading the scan ledger no longer gets slower and slower as the ledger grows.** Each part of the file counted the whole ledger again and stepped over every entry already sent; it now goes on from the last entry sent. At today's sizes this saves a fraction of a second. With 300,000 entries, which takes an instance scanning 3,000 pages a week about two years, a test download fell from 37 seconds to 3. The file is the same, but for one thing: an entry written while a file is being sent no longer makes another entry appear in it twice.
- **Finding a site's pages takes time in step with its size.** For every address found, the scanner counted the scan's whole list again, so a site ten times as large took far longer than ten times as long, and pages being scanned beside it stood still meanwhile. The list is now counted once for each sitemap or page of links, and written down some addresses at a time. Which addresses are visited or left out, and why, is the same.
- **"Check one page" starts when it is asked for.** The worker looked for a waiting check once every two seconds, so whoever pressed the button waited about a second, and at most two, before anything happened. It now looks five times a second in between, by reading one number that SQLite keeps, and only for these checks. "Scan again", scans of a whole site, schedules, the heartbeat and the housekeeping keep the two seconds, so the number of scans and of ledger entries is what it was.
- **Screens with long lists open sooner.** Every number and date on a screen was written by a formatter made for it alone, on the server and again in the browser, and making one takes far longer than using it. The formatters are now kept. What they write is unchanged.
- **"Check a page" opens at once, however large the site.** The screen asked for the site's whole overview, worked out from every page's results, and showed only the site's name and its newest checks. While that was worked out, everybody else waited too. It now reads only what it shows, and shows the same.
- **An open page no longer fetches all its data every 5 seconds while a scan runs.** The lists of issues and pages, an issue and a page asked the server for everything they show, over and over, for as long as a scan lasted. They now ask only how the scan stands. They read their data when a scan ends, and while pages are being stored at most once a minute (`openScreen` in `a11yblick.config.ts`). Rows still change by themselves in the middle of a scan, up to about a minute later than before.
- **The web app starts faster and needs less memory.** It loaded both rule engines at every start, though only the scanner uses them. It no longer does, and neither do the commands that scan nothing (`status`, `doctor`, `backup`, `restore`, `notes`, `admin create`, `--help`). Scans, scores and screens are unchanged.
- **Pages load faster on slow connections.** The app's scripts and styles are now sent compressed, whatever proxy is in front. The Nginx template now compresses pages, API answers and CSV files too, but not when the page was opened from another site, because the size of a compressed page could help that site guess the session's CSRF token. **A server that already runs behind Nginx keeps its old configuration until the lines are added there by hand** (`docs/install.md`, section 4).

### Fixed

- **The record and the issues of a very large site take less of the web app's memory.** On a made-up site of 10,000 pages, opening either could end the web app for everybody, until it started again. One person can now open them; two records of that size at once, or one of 14,000 pages, can still end it. To put the security nonce on the page's own scripts, the app searched the whole page as one text, and the search first made a copy of it of about 100 MB. The page is now searched in the pieces it was drawn in. Every script still carries the nonce, and the page reads the same, to the letter.
- **A verdict or a scan while a file is being sent no longer makes the file skip rows.** The file is the list as it stood when the download began. What has since been judged, fixed or removed, and was not yet sent, is left out; everything else is in it once.
- A page left open while a scan runs stays as it is when the connection drops or the server restarts, and shows the new result when it can. It used to go blank. Someone whose session has ended is sent to sign in.
- When one scan ended and another began at once, the record went on showing the old result.
- "Scanned again" is no longer shown when a request to scan a page again was withdrawn, or when the scan was cancelled or failed.

## [1.0.40] - 2026-12-26

### Added

- **Notes: a permanent record of who was told about a problem and what they answered.** "Add a new note" is on the screen of every page, issue and third-party supplier, on every entry in Needs review and every image of text, and on the new "Notes" screen for the site as a whole. Paste an email or a chat message, say what happened (they were told, they will fix it, they cannot, they will not) and, if you like, who. Each note is stamped with the date and time it is added and the name of whoever is signed in. There can be any number of them. Adding one is never required, and none changes a score.
- **A note cannot be changed or deleted.** The app has no way to do it and the database refuses it. Each note is sealed to the one before it, so a change made around the app shows. Notes stay when the page, the issue or the site is gone, they are in every nightly backup, and restoring an older backup keeps the notes written since.
- **A report of the notes for an auditor or a lawyer.** A site's "Notes" screen prints as one document: for each matter what was found and when, how to fix it, how it stands now, when people were told, and every answer word for word with its date and time. The notes can be downloaded as CSV, an admin can download those of every site, deleted ones included, and `a11yblick notes` prints them on the server.

## [1.0.39] - 2026-12-26

### Added

- **A report on a site's images of text, to send to the people who can fix them.** Under a site's "Images of text", a button makes a link to a web page that needs no account. It explains why a picture of text shuts people out, how to fix one and what does not fix it, then shows each image still to fix: a picture of it on its page, the address of every page it is on, what a screen reader is given in its place, what is wrong and what to do.
- **A report on third-party content.** A new screen for each site, "Third-party content", lists the maps, charts, videos and forms shown inside its pages from other addresses that fail WCAG 2.1 A or AA, by supplier, with each failure, what the test program said and what the supplier has to do. The same can be sent as a link. It says first that the people who run the site cannot fix it, and that the page cannot reach 100 while a failure remains.
- **Each link can be turned off, and stops by itself after 365 days.** The site's screen lists the links that work, who made each and until when. A link is shown once, because only its hash is kept. Making one and turning one off are in the audit log. Links end when the site is deleted and when a backup is restored.
- **Each scan records where content from other addresses is on a page,** by its host alone, so that the report can show it. No result and no score changes.

## [1.0.38] - 2026-12-26

### Changed

- **The "What this is" block is lighter.** It has thin lines in place of thick ones, smaller type and no capitals in its sentences, and its last two statements stand side by side on a wide screen. No word was removed. It takes about a third less height in the app and less than half its former height on a11yblick.com on a wide screen.

## [1.0.37] - 2026-12-26

### Added

- **A large image that could not be read is named, and a person can answer for it.** Until now a page said how many of its images had not been read, not which, and only a later scan could settle it. Each is now an item of its own in Needs review, with the page, the element, its place in the picture and what to do. A person who has looked at the image can judge it a pass, recorded with the name, the date and the time, and the page can then reach 100. If a later scan reads the image, the question goes away by itself.
- **Each entry can show its element on the page.** Under every entry in Needs review, and every element an issue lists, "See it on the page" opens the part of the page around it as it was scanned, with the element outlined. The pictures were already kept. Where there is none, the entry says so and why.
- **Every table numbers its rows in the first column,** in the app and on a11yblick.com. In a list with several pages the numbers go on from one page to the next, and the line that says which rows are shown, with the way to the others, stands above the table as well as below it and stays in sight while scrolling. The audit log says how many entries there are. A few small tables have no numbers: those that set a few fixed figures side by side, such as the score beside each engine's, where a row number would read as one more figure; and the ledger and the security findings, whose first column already is a number.
- **A site's card says when its picture was taken.** Every full scan that reads the home page takes a new one, as before; the date now shows it.
- **Needs review counts down as it is worked through.** Each element has a number in the first column. When one is judged, a check mark takes its number and the numbers below it move up by one. The line that says "1–50 of 75" stands above the list too, stays in sight while scrolling, and changes with every verdict.
- **One button passes all links and buttons that show only a symbol,** such as the arrow that leads back from a footnote. WCAG 2.5.3 is about the words a control shows, and axe-core cannot tell a symbol from a text. It covers those that show no letter, number or picture and have a name in words, and no engine called a failure. A later scan that finds words in one asks again.
- **One button passes all contrast that measured well enough, and it is easier to find.** It stands at the top of Needs review. Contrast that an engine called a failure, though it measured well enough on one plain color, has a second button, which asks for one written reason and keeps it on every item with the name, the date and the time. The screen counts what neither button covers: contrast measured too low, contrast over a picture or gradient, and contrast not measured. Those are judged one at a time.

### Fixed

- **A press of Pass or Fail can be seen.** The judged element used to leave the list at once and the next one took its place, with a Pass button in the same spot. It looked as if nothing had happened, and pressing again judged the next element. The judged element now stays where it is, marked "Recorded", with an Undo button, until the list is updated. The message above the list names the element it is about; it used to say only "a pass, for 6 items", which read as if it were about the list below it.
- **"Next" in Needs review skipped elements after some were judged.** The list gets shorter with each verdict, and the second page still began at the 51st of what was left. After ten verdicts, ten elements were passed over until the list was opened again. "Next" now begins with the first element not shown yet. None was lost or counted as judged.
- **Red text on a row under the pointer was a little too pale in the light theme:** 4.46:1, where WCAG AA asks for 4.5:1. The row's color is lighter now, and the text measures 4.6:1. The scan of a11yblick's own screens had missed it, because no pointer rests on a row there.
- **A contrast that measured below what WCAG asks for is passed only with a written reason.** One press was enough before.
- **The list of what one engine reported says whether it affects the score.** It said that none was counted as a failure, and not why the site was still below 100. It now says that they do not keep the site from 100, and names what does.

### Scoring

The formula is unchanged. While an image that could not be read waits for a person, check 1.1.1 of its page counts neither as passed nor as failed, as every check with an open question does. Before, that check counted as passed, and the page was held at 99.9 as it is now.

## [1.0.36] - 2026-12-26

### Fixed

- **A site that answers very fast could be left unscanned for a night.** Before a scan, a11yblick reads the site's `robots.txt`, and crawls nothing if it cannot. It handed its request to the encrypted connection before that connection was ready. Node, which a11yblick runs on, drops a connection that already has something to read when a request is given to it, and took a fast site's part of the handshake for that. On December 26, 2026 one site's nightly scan visited no page for this reason. Measured on the server that day, with the method then in use, 21 of 260 requests to that site were dropped; of 430 that waited for the connection to be ready, none was. The request now waits, and a connection cut before any answer is opened again at once, three tries in all. The fault was a11yblick's and not the site's. It applied to sitemaps as well; pages are read by a browser and were not affected.
- **A `robots.txt` that does not answer is asked for again** after 5, 30 and 90 seconds, also when the server reports an error of its own, and the scan's note says how often it was asked. A server that says there is no such file, or an address that may not be reached, is not asked again. If the file still cannot be read, nothing is crawled, as before.

- **A false alarm that went away was recorded as fixed.** When a site's settings name a button to press first, the next scan tests the page without the box in front. A failure that is gone for that reason is "no longer reported", because nobody fixed it. That held only if the earlier scan had recorded the box, and scans before 1.0.34 did not. A different button pressed first in the two scans now also means "no longer reported". The update puts right what was already recorded: on December 26, 2026 six issues of one site, one of them about WCAG 2.1 A or AA.

No scoring rule changed.

## [1.0.35] - 2026-12-25

Every number opens onto the exact pages, says how to fix each failure, and shows who set one aside, when and why. A check with an open question no longer counts as passed.

### Changed

- **A check with a question open counts neither as passed nor as failed (formula 5).** Until now a check counted as passed when something on the page passed it and nothing failed it, even while a question about the same criterion there was waiting for a person. It now counts as passed only when a person has judged every question about it a pass. The third engine's questions are included: it still cannot make a check pass or fail. On December 25, 2026 this concerned 3,549 of the 31,556 passed checks of the largest site, whose score stays at 99.9 (99.987 to 99.986 before rounding), and moved three others: 97.9 to 97.7, 95.7 to 95.2 and 91.9 to 91.8. The first start of this version writes any change of a site's score into its history, as a change of the rule. (The text of this entry in the tag v1.0.35 gives wrong figures for the largest site: 55,893 checks, and 99.6. They were corrected here the same day.)
- One place in the code works out what a check counts as, for the score and for every screen, so two screens cannot disagree.
- The checks not counted are a list of their own, with each page, the question, and how to settle it.
- The definition of the score says so wherever it is given: the checks that passed, as a share of those that passed or failed.

### Fixed

- **A check that neither Alfa nor axe-core tested was counted, and was missing from the list behind the number.** That happens when only the third engine, or the check of images, asks about a criterion. The list and the page now show it, with where the question comes from.
- **The Proof page left out what the third engine asks.** A trap page's figure now counts it, as a site's does. Two trap pages, one shown as having untidy headings "and nothing else" and one the repaired copy of an empty page, had no main landmark, about which the third engine asks a question (2.4.1). They now have one.
- "Pages not counted" for a criterion opens the exact checks, those a person judged a failure included.
- While a scan runs, the number of open questions beside a check stays that of the result being shown, as the score already did.
- **An engine's own failures now say what became of them.** The page behind "Alfa alone: 4 failed" was written when the site was scanned and never again. It told a reader to review what a person had already judged, and called a check simply "Passed" while a question about it was open. It now reads the verdicts as they stand: how many of the failures the score counts, and for each check whether a question is open, or who judged it, when, and the reason.
- A failure marked a false positive was shown there as failing, although the score counted that check as passed.
- **Sentences that were not true in every case.** "Neither engine could tell" was also said when one engine had passed the element. "Both engines tested these and neither found a failure" stood above checks one engine had failed. "Nothing is open on this page" was said with questions open. "Neither engine could settle" was said of failures reported by a rule that is not trusted to decide alone.
- **Large images are read on a slow server.** The time allowed for one image was 15 seconds and is now 60. On the server the cover image of one site ran out of time in every scan, which kept a finished site at 99.9.

### Added

- **A reason for every false positive in Needs review.** What an engine behind the score reported as a failure is set aside only with a written reason, kept with the name, the date and the time.
- How to fix it, beside every failure on an engine's list and a page's list, and beside every item in Needs review.
- The list of pages on which a test did not finish, linked from "Why this is not 100", and which test it was on each page.
- The evidence page says how many of the failures each engine reports by itself the score counts, and how many passed checks have a question open.
- Decisions and verdicts show the time as well as the date.

## [1.0.34] - 2026-12-25

### Scoring

- **A page that opens with a box in front of it, the rest switched off, shows 99.9 at most** (formula version 4). While the box is open, the engines pass over some or all of what is behind it, so nothing can be said to be finished. No test becomes passed or failed by this. It takes effect when a page is next scanned.

### Added

- **Pages that were not fully tested are named.** The number of pages that opened with a box in front stands beside the site's score, also when tests failed, with a list of them. Each such page says how much was behind the box and what its buttons are called.
- **A button to press first.** A site's settings can name the button that closes such a box. a11yblick presses that one button, only in such a box, and then tests the page. Saving it has the next scan read every page of the site again.
- A trap page with a fault behind a welcome box, on the Proof page.

### Changed

- A problem that disappears because a box covered or uncovered the page is "no longer reported", not fixed.

### Fixed

- The gray cover over a text field no longer hides a box that stands in front of the field in a page's picture. Where the box could let the field show through, the cover stays whole.
- The links beside a site's score, to what is waiting for a person, to the pages that were not read or were set aside, and to what the settings leave out, were missing. They are back.
- A check of one page showed 100 while questions on it were still open. It now shows 99.9 at most, as a scan does.

## [1.0.33] - 2026-12-25

No score changes in this release.

### Added

- **A notice that automated tests are only part of a review,** wherever a score is shown: the public scores page, every site's overview, record and printed report, each page's results, a single-page check, the explanation pages and a11yblick.com. It says that review by a person is still necessary, also at a score of 100.
- **Review with a screen reader is named as part of it.** The notice says that a person must listen to the pages with NVDA, JAWS or another screen reader. It names Voicecap, ICJIA's program that records what NVDA announces, and says that a person must still listen to its results.
- **It states how much is not tested.** The number of WCAG 2.1 A and AA requirements that no scored automated test addresses is counted from the software's own rule map, and each of them is listed. Statements by the W3C, the UK Government Digital Service and Deque are quoted or cited with links.

### Changed

- A score of 100 no longer says "nothing left to check". It says that no counted test failed and that no reported question is unresolved.

## [1.0.32] - 2026-12-25

No score changes in this release.

### Changed

- **The pages that explain the score are rewritten for auditors, managers and lawyers.** Can I trust this?, Proof, Technical details, Security, the public scores page and every page of a11yblick.com now use plain, exact statements that can be quoted, and each gives its limits. Slogans are gone, and one term is used for one thing throughout.
- **Questions and answers** replaces "Hard questions" on a11yblick.com. It adds the ways a person can affect what is counted, and says that a scan by the organization itself is not an independent assessment.
- The public scores page links to the federal rule and the Illinois standards that use WCAG 2.1 A and AA, and says that each has its own scope, dates and exceptions. It is not legal advice.

### Fixed

- **Statements that were wrong or went too far are corrected.** The pages said that nobody can adjust a score by hand, that a failure from either engine always counts, that IBM's engine has no effect on a score, that `robots.txt` is always obeyed and that nothing is ever sent out. The exceptions are now stated: a reviewer can mark a failure as incorrect with a written reason, two published exceptions apply to failures, what only IBM's engine reports holds a score at 99.9 until a person decides, an administrator can set `robots.txt` aside with a reason, and email, if turned on, goes through an outside mail service.
- Claims about how widely an engine is used, with no source given, are removed.

## [1.0.31] - 2026-12-25

**Many sites that showed 100 show 99.9 after this release.** Nothing about them got worse, and no test result changed: the rule for 100 did.

### Scoring

- **100 now means finished (formula 3).** A page or a site shows 100 only when no test failed, every page was read, and nothing about WCAG 2.1 A or AA is left for a person to check. Until now it needed only the first. With anything left, the score is 99.9 at most, and the reason is written beside it. What is left is never counted as a failure, so a score below 100 does not change. That covers results neither engine could settle, results only the third engine reports, results a person judged a failure, and pages that could not be read, set aside or not.
- **Settling the last open result gives the 100 at once,** with no new scan. A verdict that changes the score is written to the site's history and to the ledger.
- **A check that did not finish holds a score at 99.9 too:** a large image nobody read, or a third engine that gave no answer. The next scan tries again. Up to 40 large images are now read on a page, not 6.
- **A scan that is running, or was cancelled, no longer moves a score.** What was left to check is read from the last completed scan.
- Each site whose number changes with this update gets one entry in its history and the ledger that says the rule changed, not the site.

### Added

- **A picture of each real page on Proof.** It shows the page as it was scanned, with nothing outlined, and opens to the whole page. Form contents, email addresses and phone numbers are covered. The scanner takes it the next time it scans that site; a nightly scan reads the page for it even when the page has not changed.

### Changed

- **Every page stands in the middle of a wide screen,** and is a little wider. Lines of text are no longer than before.
- **The public scores page is much shorter.** A site's card is about a third of its old height, with every figure still on it: the name, the page counts, the last check and the picture are in one bar, and the score, its change over time and the tests behind it stand side by side. What was repeated on every card is said once, above them.
- **Cards stand out more, on every page of the app and on a11yblick.com.** In the light theme a card is now clearly darker than the page. In the dark theme, where the page is already near black, it is lighter than before. Edges are stronger in both, and small text was adjusted to stay readable on the new shades.
- The Proof page no longer has "Not perfect, and still 100". In its place are the pages where nothing failed and something waits for a person, which now stop at 99.9.

### Fixed

- The Pages list and the printed report rounded each page's score to a whole number, so a page at 99.9 was shown as 100%.
- A change to how the score is added up no longer makes the next scan call real fixes "No longer reported": only a change to the tests does.
- A broken list that was emptied is now counted as fixed. It was dropped without a trace.
- A line of text that changes in more than its numbers while a page is tested is noticed even when the browser reports only the change.

### Security

The sixth audit's findings (`security/audits.json`), which now carries an assessment of the whole app for managers and auditors. It opens with what the app is built to do and how that can be checked.

- A small hostile page could end the scanner's process while its picture was prepared. What the browser would send is counted first, and too large a page gets no picture. If a page stops the scanner all the same, it is tried again last and alone, and then given up.
- A picture whose grey covers were removed or moved while it was taken is thrown away.
- An update that starts while the database is busy tries its start-up work again, and `/health` says it is not ready until that is done.
- A script signed in as an editor can no longer push a site's first scores out of its public history, or fill the ledger: repeating a decision writes nothing, and there is a limit a minute.
- A picture of a real page on Proof is served only while the page is still on Proof, and asking for one costs almost nothing.
- One ledger entry that cannot be read no longer keeps an admin from the others.

## [1.0.30] - 2026-12-25

No score changes with this release.

### Changed

- **Cards stand out from the page, everywhere in the app.** In the dark theme they are clearly lighter than the page behind them; in the light theme the page is a step darker than the cards. Edges are stronger in both. Where several sites are on one page, each card has the site's name in a bar across its top and more space around it, so it is plain which figures are whose.

### Fixed

- Choosing a real page for the Proof page no longer asks which site it belongs to when only one site scans it. A site whose settings leave the page out keeps an old copy, and that copy was counted.
- A space after the site’s number ("11: https://…") no longer stops the choice from being saved.

## [1.0.29] - 2026-12-25

No score changes with this release.

### Changed

- **A failure is no longer called fixed when a11yblick itself may be the reason it is gone.** If the tests changed between the scan that last found it and the scan that did not, it is now "No longer reported": it has its own place in the issue list, is left out of every count of fixes, and does not count as having come back if it is found again. A real fix made between those two scans is worded the same cautious way. What earlier scans recorded is put right by the same rule. The scan ledger is not touched.

## [1.0.28] - 2026-12-24

Scores can change with this release, and more results can appear under Needs review. 1.0.27 was not released; its changes are here.

### Scoring

- **Where the W3C's own rule passes what an engine fails, the W3C's rule now decides.** There is one such case so far: a list with nothing in it, such as the place where a site will later show a notification. Alfa fails it; the W3C's rule passes it. It never applies when axe-core fails the element too. Every case is listed with its reason on the technical details page, here and on a11yblick.com. Issues that were only this are taken back, not counted as fixed. The scan ledger keeps what earlier scans said.
- **A page with a clock on it can be scored.** A page is left out of the score if it changes while it is tested. A line of text in which only the numbers change ("Up 6h 36m 7s") no longer counts as a change. Any change of wording, or to the page's code, still does.

### Fixed

- **Alfa now sees each site's whole design.** On meeting one kind of style rule it does not know, Alfa dropped the entire style sheet without saying so. On 8 of the 9 sites then monitored it had tested pages without their main style sheet. axe-core was not affected and tested every page in full, so what the two engines both test was still tested once. On the home pages of those sites no new failure was found; one false alarm is gone (a hidden message for screen readers, taken for visible text). Alfa now also asks whether the keyboard focus can be seen where a style sheet changes it, so Needs review grows on some sites.
- "Last scanned" says what became of every address, so that it adds up beside "Pages in the score": "15 addresses: 14 pages tested, 1 not a web page".

### Tests

- The carousel trap page changes its words, many times a second. It had changed only a number, and slowly enough for a scan to fit between two slides.
- The test of how many live status streams one account may hold keeps hold of its own connections. Node could close one in the middle of the test, which then failed; the limit itself always held.

## [1.0.26] - 2026-12-24

No score changes with this release.

### Fixed

- **The third engine now finishes on the server.** On sites with very large style sheets it ran out of time on every page, so it gave no answer and made scans slower. One of its rules took three quarters of the time, comparing every element with every style rule. That rule can only pass a page or ask a person to look, never fail it, so it is left out. Every other rule of IBM's still runs.
- **The third engine may take up to a minute on a page, not ten seconds.** With the short limit, whether a very large page was checked by it depended on how busy the machine was. On the server the largest page tried needed 30 seconds with two pages being scanned at once; most need a few.

### Changed

- When two scans of the same recorded page differ, the determinism check names the part of the result that differs.

## [1.0.25] - 2026-12-24

No score changes with this release.

### Added

- **A third engine checks the score.** IBM's Equal Access Checker tests each page after its score is settled. It never changes the score, up or down. A site's overview and its auditors' page show how often it agrees with the score, its own figure, and how many elements only it reports. Those elements wait in Needs review, with the reason "Only the third engine reports it", for a person to judge. The figures appear after a site's next scan.
- The trust page shows how the third engine does on the W3C's test cases, misses and false alarms included, as it does for the other two. The technical details say how it is used and why it does not count.
- **a11yblick.com has a page of hard questions:** what a sceptical manager, auditor or lawyer asks about a home-made checker, each answered in a few sentences with a way to check the answer. It says what has not been shown yet, too. The trust page links to it.

### Security

The fifth red team and blue team audit. One high, five medium, three low and three informational findings; eleven are fixed and one, informational, is accepted. The Security page describes each.

- **A page can no longer hold up the scanner or fill its memory** with very long element names, titles or answers. What a page hands over is counted before it is sent and again when it arrives.
- **A page that brings the scanner down is given up after three times.** It is recorded as failed, which closes no issue, and the rest of the site is scanned. The same goes for "Check one page".
- **No scanned site can hold up the app for everyone** by swapping thousands of failures for others, or with addresses full of slashes.
- **Voicecap's reports are read by a process of its own,** with a limit on its memory. A bad report costs only that reading.
- **The app refuses a scan database whose tables are not as a11yblick makes them,** and one bad value in it no longer breaks a screen or the public pages.

### Fixed

- **The same page is now laid out the same way each time.** A script that places a menu by measuring its text could do so before or after the web fonts arrived, so one link at the edge was tested in some scans and not in others. No score or failure was seen to change by it. The page is now told to measure again once its fonts are there.
- A page is no longer taken for changed when a script leaves an empty class on an element. Pages with such an element are read once more in full at their next scan.
- The trust page said that marking a false positive was the only way to take something out of the score by hand. A page can also be set aside, and part of a site left out. It says so now.

### Changed

- **A restore leaves the public pages off** and says so, if they were on when the backup was taken. Turn them on again under Admin → Public summary.
- **Choosing a page for Proof that is in more than one site asks which site is meant.** The form shows the site's name, because the name is public.

## [1.0.24] - 2026-12-24

### Added

- **What NVDA said on a page, beside its results.** An instance can be given the address of a Voicecap site (`A11YBLICK_VOICECAP_URL`). The web app fetches its reports every six hours, matches them to pages by address, and shows on each page the day NVDA, a screen reader, read it, how much it spoke, its first lines, and a link to everything it said. A site's overview and its auditors' page say how many of its pages have been read, and the list downloads as a CSV. It never changes a score, and it is never said that a person listened. If Voicecap cannot be reached, the last reading stays, with its date. A token is sent only if one is set, and only the web container has it.

## [1.0.23] - 2026-12-24

### Added

- **Check one page**, in the main menu for editors and admins: type any public web address and see its score, every failure with its code, what a person should look at, and what each engine said. The page need not belong to a site. Nothing is written to any site, only whoever asked sees the result, and it is deleted after a week. The other server's robots.txt is obeyed, private addresses are refused, and each person has an hourly limit.

### Changed

- **The first screen leads with the pages that have failures, not the number of issues.** One problem on 27 pages, in 29 images, was shown as "3", because an issue is one way of writing the code. It now says 27 pages, and 29 elements to fix in 3 groups. The overview explains each of these in plain words, and the issue list leads with pages and elements too.
- **What has been fixed is said beside what is left:** elements fixed, pages cleared and groups finished, for each site and each issue. Something counts as fixed only when a scan has read its page again and no longer found it, and not when the same problem is still there written differently.
- **Failures are named by what is wrong.** They carried the rule's name, which says what should be so: a page without a title was listed as "Page has a title". Now it is "Page has no title", and so for every check that can count in the score, on the screens, in the reports and in the CSV files. What nobody has settled, under Needs review, keeps the rule's name.
- The main menu is set a little tighter, so that it stays on one line with the new item.

## [1.0.22] - 2026-12-24

### Added

- **Beside every page address, an icon that opens the page itself in a new tab.** The address still leads to its results here, so the two can be looked at side by side: in Pages, Issues, Needs review, Images of text, Record, Scans, the report and the auditors' answers. Where an address has no results of its own to lead to, such as a site's card, the address itself opens the page.

## [1.0.21] - 2026-12-24

### Scoring

- **A PDF placed on a page as if it were an image, and described only by the PDF's file name, now fails 1.1.1.** Most browsers show a broken image there, and 1.0.20 looked only for the names of image files. A PDF's name on a real image, such as an icon, is still left alone. One page on the sites we scan is known to have this.

### Fixed

- **The overview said the count of pages with an unreadable image "is not part of the score"** beside a score those very pages had lowered. It now says how many of them lower it and why, and that Needs review counts single results, not pages.

### Security

- **A real page chosen for Proof is shown only while the public summary is on.** With it off, someone signed in could still read the address and score of a chosen page on a site they were not given. No page had been chosen on any instance we run.

## [1.0.20] - 2026-12-24

### Scoring

- **An image described only by its file name now fails 1.1.1.** Agency flyers were posted as images with descriptions such as "Mock Trial Flyer.jpg", and sites holding them scored 100: both engines pass an image that has any description. The W3C lists a file name as a failure (technique F30). This is the one scored test that is a11yblick's own. It can only lower a score, is labelled as its own, and is credited to neither engine. A site with such images scores lower from its next full scan, and each one fixed or deleted raises it again.

### Fixed

- **A site's overview said "both engines could settle" the checks in its score.** The score counts every check at least one of them settled, which is more than either settles alone. The figures were right; the words were not.
- **"A full scan has been requested" stayed on the overview after the scan had finished.** It now goes when the scan starts, and says so when it ends.

### Added

- **Images full of text are pointed out, and never scored.** A large image with a lot of text that is not on the page goes to Needs review, with what to do: type the details on the page, or delete the image. It says when the page links to a PDF. The words are read on the server, compared and thrown away; only how many there were is kept. The reader has no neural network.
- **"Pages with an unreadable image", beside the score.** Each page counted once, with a list that says which kind each image is, how the count has changed, and a CSV to send to the people who can edit the pages. Signed-in screens only.
- **The color sample in Needs review enlarges**, and shows the element outlined on the page's own picture. The outline appears after the site's next scan.
- **A site's picture on the first screen opens that site.**
- **A trap page for the image full of text** (26): it scores 100 and must be asked about.
- **A trap page for the file name** (25), on the Proof page: both engines give it 100, and the combined score is 85.7.
- **Ten more broken pages on Proof**, 36 in all, and each fault now says what to fix. The first is a flyer whose details are only in the picture.
- **"Not convinced? Cross-check with WebAIM"** on Proof and on every page's own results: it opens the page in WAVE, a checker a11yblick has no part in. The example pages are now public on a11yblick.com so that WAVE, or anything else, can read them.
- **Proof on a11yblick.com**, with one page's score worked out step by step. Its header is one row on a wide screen and folds behind a Menu button on a narrow one. Every release now checks that site too: both engines, dark and light, no A or AA failure, nothing wider than a 320-pixel screen, and a menu that works from the keyboard.
- **Real pages with real scores on Proof.** A superadmin chooses them, one by one, under Admin, Public summary; none is shown until then. Each shows its address, its score, each engine's own figure and the requirements it fails.
- **"a11yblick's own check"** as a choice under Found by on Issues, and as a row in the overview's table of who found what.

## [1.0.19] - 2026-12-24

### Added

- **New alerts are emailed to every superadmin** when email is set up: a scan that failed, stalled or was blocked, a backup that failed, a server low on memory. The message gives the kind of alert and a link, never text the scanner wrote. One message for several at once; alerts from before the update are not sent.
- **An alert when the scanner stops reporting** for ten minutes. Until now only the status page showed it.
- **A failure inside an embedded chart, map or video says whose it is:** "Inside an embedded frame from" and the host, in place of "The page as a whole". It appears once the page is next scanned. The failure counts as before.
- **How many passed checks had something undecided beside them,** on the overview, for each success criterion and on the printed report. The score is unchanged.
- **Each site's settings say which guidelines to show.** WCAG 2.1 A and AA always; AAA, and WCAG 2.2 with best practices, only if ticked, and neither is to begin with. Left off, they are on no screen, report or download of the site, and an old link to such an issue says it is not a failure of the standard the site is checked against. They are still recorded at every scan, and never counted: no score changes.
- **A CSV of Needs review,** following its filters, with why each element is uncertain and what was measured.
- **The full CSV has a button on Issues,** and a column with what each engine said about the element, in its own words.

- **Ten questions an auditor, counsel or a manager asks, answered for one site** under Admin, Answers for auditors: the score and how it changed, how often the site is tested, what fails, what was fixed and when, who decided what, and more. Each answer is read from the database as it is opened, and downloads as a CSV.
- **A page for auditors on every site,** with the same ten answers in full view, made to be printed. Someone with an Auditor sign-in for the site can open it too, and follow each figure to what is behind it.

- **The public scores page shows how each site's score is made:** the tests passed and failed and the score for Alfa alone, for axe-core alone and for the two combined, and how they are combined. No finding or page address is public, as before. The page also says "web pages", and that files such as PDFs are not among them.

- **A small picture of each site's home page** on its card, on the Sites screen and on the public scores page, to tell one site from another. Emails, phone numbers and form contents are covered. Each appears once the site has been scanned by this version.

- **"Scan now" for a new site,** large and at the top of its settings, where adding a site leads. It saves what is filled in and starts a full scan. A nightly incremental scan is ticked to begin with.

- **"Don't believe a score?"** The public scores page links each site to its report in WAVE, a free checker that uses neither engine, and names two others.
- **Proof: what does not score 100.** A page, public with the other public pages, that shows every trap page the release tests use: a picture, what is wrong, Alfa's score alone, axe-core's alone, the combined score and the repaired copy's, and all the broken pages scored together as one site. The release tests fail if a figure on it differs from a fresh run.

### Fixed

- **The full CSV of open issues holds only what is still open.** It also listed elements already fixed, and those of pages no longer scanned, told apart only by a column.
- **An issue names as many pages as it counts.** A page set aside as the second address of another, with and without a trailing slash, was still named under the issue.

### Security

The fourth red team and blue team audit: one high finding, six medium, four low and three informational, all fixed. They are listed on the Security page and in the README.

- **A page could use up the scanner's connections, and a failure on another page was then recorded as fixed.** Each page now has a share of its own, and a page that was refused a connection for the scanner's own reasons is not read as scanned.
- **Text on a page could freeze the scanner or fill its database.** Messages, addresses, names, notes and robots.txt rules now have limits, set far above anything a real page was seen to have.
- **An email address or phone number could be stored** when broken markup made it part of a name, and could be seen in a page's picture when it came from a style sheet or a closed shadow root.
- **Backups and restores check what they are given:** a link in place of the database, an empty copy and the wrong kind of copy are refused. The web app does not open a scan database whose tables were replaced.
- **The list of pages waiting for a rescan has a limit,** so many requests for it no longer slow the app.

### Changed

- **"Commercial-grade" is gone** from every page, the README and the social card. The heading says what can be checked instead: "Two industry accessibility engines. Every page. One score." Two more claims a reader could not check are gone from a11yblick.com and the card.
- **Each score says what it leaves out:** how many parts of the address the site's settings exclude, on the public page too (a count, never which).
- **A third checker is named at the top of every public page:** IBM's, free, with no part in the score, for anyone to run on any page.
- **The name in the top bar opens this app's own front page,** not a11yblick.com, which is now linked at the foot of every page.
- **a11yblick.com's front page shows a real site's first score** in place of the demonstration site's, whose faults are planted. The sample reports are as they were.
- **The account link in the top bar says "Your account"** in place of the person's name. For an account named "admin" there were two links that read alike.
- **The Security page counts every audit's findings,** and whether an open one is critical or high, from the record itself. Fixed is green, open is red, mitigated or accepted is yellow.
- **The weekly self-check removes the demo site again** when it passes, so an invented site no longer stands among the real ones. After a failure it stays, to be looked at.
- **A page's `http://` address is no longer a second page** on an `https://` site. The https page is scanned, and a stored http copy is retired at the end of the next full or incremental scan: neither open nor fixed. **This changes which pages a score covers.** On the first instance it affects one page, the ICJIA home page, which was counted twice.

## [1.0.18] - 2026-12-24

### Added

- **A backup every night, by itself.** At 1:30 AM, before the night's scans, the web app copies both databases while everything runs. Each copy is checked, compressed, read back from the disk and checked again before it counts as a backup. The newest 14 sound ones are kept, apart from the copies made before updates. A night that was missed is made up, one that failed is tried again every hour and raises an alert, and nothing has to be set up on the server. `a11yblick backup --nightly` takes one at once, `restore` reads the compressed files, and `doctor` says how it stands. The backups are on the same server: they do not replace a copy kept elsewhere.
- **The status page shows the nightly backup to admins:** when the last one was taken, its size, what is in it, how many are kept, when the next one is due, and a notice when it is late or failed. The public status page is unchanged.

### Fixed

- **A backup can no longer start over without end.** SQLite begins a copy again whenever something is written to the database meanwhile, and the scanner writes every two seconds. The copy on a small server already took nearly that long, so as the database grew, backups, and with them updates, would have stopped finishing.
- On a phone, a date on the status page no longer runs over the figure beside it.
- **A score chart's description for screen readers gives the lowest and highest score too,** which the line shows to everyone else. Every score and its date was already in the table below the chart.

### Changed

- **Technical details says exactly when a rule stops deciding alone, and what the scanner's proxy refuses.** One wrong failure on an approved W3C test case is enough. The page also said that a failure goes to Needs review when the other engine cannot tell; it counts, as it always has, and the page now says so.
- **A tagline: "Your site's accessibility, at a glance."** It is on a11yblick.com and on the social card, and the public scores page opens with the same words.
- **The public scores page says what 99.9 means:** while even one test fails, the score shows 99.9 at most. The page publishes nothing it did not before.

## [1.0.17] - 2026-12-23

### Fixed

- **Every contrast on a long page is measured.** The scanner stopped after 60 on a page, so an article with more footnotes than that had the rest listed as not measured. It now measures up to 200, in at most 20 seconds a page. Measurements are shown to a reviewer; no result and no score changes.

## [1.0.16] - 2026-12-23

### Added

- **One pass for every contrast that measured well enough.** On Needs review, an editor can pass in one step every item not judged yet where the engines could not tell, the text is on one plain color and the measured ratio meets WCAG 1.4.3. Text over a picture or gradient, anything an engine called a failure and anything not measured stay to be looked at. The button says how many it covers and asks again; each item keeps who passed it and when, and says it rests on the measurement; the audit log has an entry. If a later scan no longer measures one as enough, it is open again. All of them can be taken back at once. No score changes.

### Fixed

- **A site in a folder of another site can be added as it is typed.** `https://www.example.gov/parks`, without a slash at the end, was cut back to `https://www.example.gov/`, which is another site. It now keeps its folder. Its own `sitemap.xml` in that folder is read when there is one, even if robots.txt names only the larger site's, and the folder's address without the slash counts as the same page as with it.

## [1.0.15] - 2026-12-23

### Changed

- **Needs review is about WCAG 2.1 A and AA.** The list opens on those items, and every count of it (overview, pages, record, report, trust page) counts only them, as does "Confirmed by a person". Items about AAA, WCAG 2.2 or best practices are kept: a filter, "Standard", shows them, and the list says how many it is leaving out. No score changes.

### Fixed

- **A page left out of a site's scope after it had been read now leaves the score and Needs review.** It kept its last result for good. The next full or incremental scan now records it as skipped, with the reason; its open findings are marked "page gone", never fixed. A page let back in is read again. This can move a site's score, at that scan, if pages were left out after they had been read.

## [1.0.14] - 2026-12-23

### Fixed

- **Images on a page whose content arrives late are now loaded before it is tested.** A page is scrolled through once so that images which wait to come into view load. When a page asked for its content a moment after loading, that scroll had already passed, and its images were tested as empty placeholders. Such a page is now scrolled through again. It showed as a recorded page giving different results in one of five runs. On the twelve recorded pages no finding and no score changes; four of them take about half a second to a second longer.

## [1.0.13] - 2026-12-23

### Changed

- **Red no longer means two things.** It stays the main color: the brand, buttons, section labels, the focus ring. What was measured has colors of its own, the same on every screen: blue for score history, scan progress, counts and review evidence, purple for Alfa, cyan for axe-core. Passed, needs review and failed keep green, amber and red. The colors are muted, high in contrast, and can be told apart with red-green color blindness (design §11.1).
- **A dot for each check on every trend line,** with the first and last dates under it. Point at the line to read any dot's date and score; under the larger charts, "Every score and its date" lists them all.
- The engines table on a site's overview shows each share as a bar.

### Fixed

- The pull request check could finish without its comment: during a comparison of about two minutes GitHub closed the idle connection, and the comment was sent into it. The report was only in the run's summary. A dropped connection is now noticed and tried again.

## [1.0.12] - 2026-12-23

### Added

- **A check before a site goes live.** `a11yblick ci` compares the preview of a pull request with the live site, page by page, with both engines, and reports only the failures that are new, each with its element and how to fix it. `ci/action.yml` runs it as a GitHub Action: it waits for the preview Netlify made for that commit, writes one comment and keeps it up to date, and only warns unless told to block (`docs/ci.md`, design §17.1).

### Fixed

- Measuring contrast waited two seconds for every element that is not displayed, such as a phone's menu on a wide screen. A page with four of them took eight seconds longer to scan than it needed.

## [1.0.11] - 2026-12-23

### Added

- **Keyboard focus, seen.** For each element whose keyboard focus only a person can judge (WCAG 2.4.7), a scan now takes two pictures, without focus and with it, and Needs review shows them side by side and says whether anything changed. "Keyboard focus" narrows the list to no visible change, a faint change or a clear one. Evidence for the reviewer: no result and no score changes. Form contents, email addresses and phone numbers are painted over before a picture is kept. They appear after a page is next scanned (design §5.10, migration `0017`, `scanning.focus`).

## [1.0.10] - 2026-12-23

### Added

- **One verdict for the same element on every page.** Needs review lists an element that is the same on several pages once, with the pages it is on, and "Pass on all 42 pages" judges them together. Items are the same only if their check, place, HTML, reason and measured contrast are; a verdict someone else gave is never written over. "Every page separately" shows the list as before. Migration `0016`.
- **Contrast in the phone layout.** Text that is not on the page on a wide screen, such as a phone's menu, is measured at 375 pixels wide, and the measurement says so. Like every contrast measurement it is evidence for the reviewer and changes no score. It appears after a page is next scanned.
- **The server's memory, for admins, on the status page:** what is available now, the lowest in the last 24 hours, and swap. The page warns when less than 15% is available, and an alert is kept under Admin, System when that lasts for a minute (`instance.memory` in `a11yblick.config.ts`). The public status page is unchanged.

### Fixed

- The status page's link to Admin, System was missing for superadmins.

## [1.0.9] - 2026-12-23

### Added

- **Proof of a fix, on one sheet.** A fixed issue says when it was found fixed, to the minute and with the time zone, which scan found it, how many pages and elements it covers, and that scan's entry and hash in the scan ledger. Each element in the list has its own time.
- **Print this as a report**, on every screen of a site: prints what is on the screen, filters included, headed with the site, who printed it, when, the version and the address it came from.
- **An information icon beside each engines cell** (an issue, a page, Needs review, Check a page): what Alfa and axe-core each answered about that element and why it failed or could not tell, in the engine's own reason. It opens on hover, keyboard focus or a tap, and the reasons are written out on paper. Scans keep the reasons from this version on; a result from before says that its reason was not kept.
- **Time zone**, under Your account: times are shown in it for that person. Until one is chosen they are in the server's own zone, where scan schedules stay.

### Changed

- Every time on screen names its time zone.
- An element's fix time is when its page was read, no longer when the whole scan ended.

## [1.0.8] - 2026-12-22

### Added

- **Every check now says what to change.** 98 of the 141 checks, among them the ones found most often (target size, font size units, line height, capitals), only pointed at the rule's documentation. Each has its own words for what is wrong and how to fix it, on screen and in the CSV, and a test fails if a check is ever added without them.
- The advice for a control whose visible label is only a symbol, such as a footnote's return arrow, is a change both engines pass.

### Scoring

- No change.

## [1.0.7] - 2026-12-22

### Changed

- **A page scanned again no longer waits for a long scan.** Asked for while a full or incremental scan of the site is running, it starts at once beside it, takes the next free page slot, and moves the score when it ends. Before, it waited until the long scan was over, which on a large site is hours, or was folded into the next one. The number of pages read at once is the same as before.
- The screens say which of the two they mean: the pages being scanned again, or the scan of the whole site.

### Scoring

- No change to how a score is worked out. A page's newest result is still the one read last: a long scan leaves out a page that was scanned again while it ran (design §6.3).

## [1.0.6] - 2026-12-22

### Added

- **A button to the left of every page scans it again, at once.** It is on the Record (which had none), on Pages, and on the list of where an issue occurs, for anyone who may change the site. How the scan is going is said under the page's address, and the figures change when it ends.
- **The Record says which page each open finding is on.** It gave only how many. Where a finding is on several pages, the first are shown and a button lists the others in place, here, on Issues and on an issue's own screen; each page can be scanned again from there.
- **An issue's own screen offers its full CSV beside the button that scans its pages again:** every element still to fix, on every page, with its HTML, what is wrong and how to fix it.

### Fixed

- **The score no longer runs into the table beside it.** On the Record and the overview it is as large as its own column has room for.

### Scoring

- No change.

## [1.0.5] - 2026-12-22

### Security

- **The third red team and blue team audit: seven findings, all fixed; none critical or high** (README, "Security audits").
- **A large page can no longer hold the scanner past its time limit.** Alfa's audit runs on a thread of its own, which can be stopped (`scanning.limits.engineMemoryMb` is its memory limit) and is ended when a large page has made it grow (`engineKeepMb`). On the heaviest page of a real site the scanner needs less memory than before: 1.2 GB for one page at a time, 2.2 GB for two.
- **One account can no longer hold up the app for everyone.** Requests for a whole site's results take turns, and only so many may wait for one account.
- Access is checked before an issue, a page or a scan is looked up in full; failed sign-ins are counted for a wider IPv6 network too, and only 32 passwords are checked at once; a backup is private from its first byte; the scanner gives way to the web app when the server is busy.

### Changed

- Playwright 1.66.1, which brings Chromium 161. The accuracy run on Linux gave the pinned results.
- Vue 3.5.48 and TypeScript 7.1.2. Dependabot no longer proposes another major version of Node for the images: the project stays on Node 24.
- The unattended run among v1's open checks is two weeks, not four (design §19). It has not begun.

### Scoring

- No change.

## [1.0.4] - 2026-12-22

### Changed

- The README's and a11yblick.com's screenshots show the app as it is since 1.0.3.
- **The sample score on a11yblick.com is coloured by the app's rule**, so its 77.2 is amber. It was in the site's red, which now means below 70.

### Fixed

- **"Times checked" on the public summary counts every check.** It left out scheduled scans that found no changed page, though the trend beside it included them: a site checked three times could say 1.
- **The public summary no longer says a site "has been checked once" when it has one score.** A check that could not settle a score is still a check. It now says that the site has one score so far, and says so when it has none.

### Scoring

- No change.

## [1.0.3] - 2026-12-22

### Changed

- **Every site and every block of data stands in its own panel.** The list of sites is now a panel for each site, with its score, trend, open issues, pages and scans in the same columns all the way down; on a phone every figure is shown, where the table hid all but the score. A site's overview, its issues (a panel for each success criterion, columns aligned between them), an issue, a page, scans, settings, the record, the public summary, Status and Admin follow. On paper there are no panels.
- **Long tables are broken where the subject changes**: success criteria by the four WCAG principles, with the count in each state above them; a page's findings by whether they count toward the score.
- **The colour of a score says how high it is**: green at 90 or above, amber from 70 to 89.9, red below 70, with a key beside the scores (`scoreColours` in `a11yblick.config.ts`). It used to say whether every page had been read, so a 77 was green; that is still said in words beside the score, and a provisional score keeps its label.
- **Trends say their figures**: first, lowest, highest and now on a site's overview and the public summary, and the change in words in the list of sites.
- **One place to scan from on a site's overview.** There were two, with different buttons marked as the main one.
- The bars by conformance level use the colours of passed, failed and needs review.

### Fixed

- **Pages passing a success criterion open onto those pages.** The figure always opened axe-core's own passes, so a criterion only Alfa tests (2.4.7, for one) said 14 and opened an empty list. It now opens the checks as the score counts them, a reviewer's false positives included.
- **Status counts scans that are waiting to start**, and names them. It said 0 while one was waiting.
- **Issues not sorted into content or code were labelled "not scored" in the list of sites**, and linked to the wrong list. They are scored. They are now called "not sorted", are in the site's total, and can be filtered for.
- **A site that has never been scanned no longer shows 0 open issues in green.** It says that the number is not known yet.
- Pages printed from the dark theme use the darker green, red and amber: the score was pale green on white paper.
- Admin → System said the worker was "Completed" when it was running.

### Scoring

- No change.

## [1.0.2] - 2026-12-21

### Security

- **Second red team and blue team audit** (December 21, 2026; `security/audits.json`, and the README). No critical or high finding in the software that runs; two medium, four low and three informational, all fixed:
  - One page could hold the scanner for good: a page whose script never yields was never given up. Everything done with one page now has one limit, five minutes (`scanning.limits.pageMs`), after which it is recorded as failed.
  - A site that makes up links could fill the database and slow the scanner. A scan's list stops noting links it would skip at 50,000 addresses (`addressesNoted`), and adding a page's links no longer takes longer as the list grows.
  - Names that do not resolve could hold up every other lookup in the egress proxy. Lookups have a time limit, and 64 threads instead of four.
  - An email address in a link's encoded form (`ada%40example.org`) was kept in stored snippets. It is masked; issue fingerprints are unchanged.
  - Live status connections are limited to 20 for each account.
  - `tar` and `minimatch`, used by Nuxt's build tooling only, are held at releases without published advisories.
  - The public summary drops a deleted site at once; a page number without end gives an empty list, not an error; the audit log names the right role for an account made with `a11yblick admin create`.
- **The two findings the first audit left open are fixed.** Base images are named by digest and GitHub Actions by commit, with Dependabot proposing newer ones; the sign-in limit counts an IPv6 address by its /64 network.

### Fixed

- **"Check a page" results are kept for seven days, as documented.** They were removed after one.
- **Every scan is stamped with the release that made it.** The scanning code called itself 0.0.0 on every result and in its user agent, so a result could not be traced to the code behind it. It now says the release's number (`a11yblick/1.0.2`). Results already stored keep the stamp they have.
- **CI keeps the gates' results when a gate fails.** The folder's name starts with a dot, and the upload skipped it.
- **`SECURITY.md` describes the software as it is.** It named features v1 does not have (two-factor sign-in, stored site credentials, deploy hooks, API tokens).

### Scoring

- **The accuracy baseline is now CI's Linux run**, because servers run Linux; it was recorded on a Mac, and two gates had been failing in CI over it, version 1.0.0's and 1.0.1's included. No score, rule or trust level changed. On Linux axe-core gets one more W3C test case right, and one recorded page has one item fewer to review (`corpus/ledger/log.md`).
- No change to how a page is scored. A page that takes more than five minutes to test is now recorded as failed; before, its scan did not go on.

## [1.0.1] - 2026-12-21

### Added

- **Colour says what state a thing is in.** Throughout the app a state is now red when something is wrong and counts (Open, Failing, Failed, Stalled, Judged a failure), green when it is settled and sound (Fixed, Scanned, Passing, Passed, Completed), and amber when a person has to look or a page was not read (Needs review, Not judged, Acknowledged, False positive, Blocked, Unstable, Paused, Cancelled). Counts follow: criteria failing and open issues are red when there are any and green at none, and things to review are amber, in the lists of pages, issues, criteria and sites, a scan's pages, the record, and the figures on the overview, a page, Check a page and Status. The word and the mark still say it, so nothing depends on colour alone; print stays black.

### Fixed

- **Two screenshots showed the “What this is” band and little else.** The pictures of the “Can I trust this?” page (on a11yblick.com's trust page and in the README) and of the sample reports (README) were taken at the top of the page, so since the band was added they cut the page's own heading off. Both now start at the heading.

### Changed

- **The README and the landing page describe version 1.0 as it is.** Both now say that every issue is listed with the exact page it is on and has a Scan again button, and the README's list of what v1 does adds setting an unreadable page aside. The screenshots are retaken from the current app, and the description of the overview picture matches what it shows.

## [1.0.0] - 2026-12-21

**Version 1.0.** No change to the software since 0.1.6: this release is the name. Everything planned for v1 (design §3) is built, passes its tests and accuracy gates, and has been monitoring real sites on a first server.

It is released on the maintainer's decision, after that use, and **without the four success criteria of design §19 being met**: the instance has not yet run unattended for four weeks, no recorded page has a person's verdict to compare the findings with, no check for a false "fixed" has been made over such a period, and nobody but the maintainer has installed it. Those stay open checks (design §16), and the README, the landing page and the design document say so.

## [0.1.6] - 2026-12-21

### Added

- **Scan again, beside every finding.** For the moment after something has been fixed: the issues list has a **Scan again** button on each issue, which reads every page the issue is still open on; an issue's own page has **Scan its pages again**, and a button for each page under Where it occurs; the pages list has one on each page. It is a scan for the record (design §6.2), through the queue: what is fixed is marked fixed, what has come back is reopened, the site's score moves with it, up or down, and the scan and the score it left go into the score history and the ledger like any other scan. Buttons pressed while a request is waiting become one scan. The page looks again every few seconds while the scan runs and says when the new result is in. Editors and admins only; pages set aside are left alone; each request is in the audit log.
- **A list of issues says which pages.** Under each issue, the exact address of the first pages it is on (`crawl.issuePagesShown`, three), each a link to that page's findings, then a count of the rest. The issue's own page lists them beside the page count too.

## [0.1.5] - 2026-12-21

### Changed

- **The red accent is the red of w1913.com**, without the shift towards pink that 0.1.4 gave it: `#ff5a47` on the dark page and `#c8102e` on the light one. Measured: accent text 6.4:1 on the dark page and 5.6:1 on the light one; text on the colour block 6.4:1 (dark) and 5.9:1 (light). On the dark page this is the same hue as the red that marks a failure, which is lighter; a failure is always said in a word and a mark as well. The social card and the README screenshots are retaken in it.
- **The landing page and the README say which release is current**, in place of "Version 1.0 is not tagged yet", which read as if nothing had been released. Releases are tagged; the name 1.0 is held back until the criteria in design §19 are met.

## [0.1.4] - 2026-12-21

### Changed

- **The red accent is brighter**, a vivid red against the near-black page in place of the dusty one: on the dark page the colour block is bright red with near-black text on it, and on the light page a deep red with white text. Measured: accent text 6.6:1 on both pages; text on the colour block 6.6:1 (dark) and 6.9:1 (light). These are above the 4.5:1 that WCAG AA asks and below the 8 to 9:1 of the first red. The social card and the README screenshots are retaken in it.

## [0.1.3] - 2026-12-21

### Added

- **What a11yblick is, said at the top of every public page**, as a picture: "A commercial-grade accessibility scanner for websites", three steps (give it a web address, it tests every page, you get one score), what it scans (web pages and whole websites) and what it does not (files: for those, audit.icjia.app), and that **no AI is used**: every check is a fixed, published rule, nothing is sent to an AI service or used to train one, and findings stay in the instance's own private database. On every page of a11yblick.com, on the app's sign-in page and every page a visitor can read, and on "Can I trust this?" and "Technical details" for everyone. The words are set once, in `a11yblick.config.ts` (`instance.what`, `instance.pitch`). The README opens with the same.

### Changed

- **A new social card and new README screenshots**, in the red, from a fresh scan of the demonstration site.
- **The accent colour is a desaturated red**, in place of blue, in the app, on a11yblick.com and in the favicon, so that each of the accessibility tools has its own colour. Measured: accent text 8.0:1 on the light page and 9.6:1 on the dark one; white on the colour block 7.1:1. Failures keep their own, stronger red, and are still always said in a word and a mark as well.

## [0.1.2] - 2026-12-21

### Scoring

- **A page no scan can read can be set aside by an admin, and put back** (design §7.3). No figure changes: a page that could not be read was already in none. What changes is the score's standing: a site whose only unread pages are set aside is no longer marked Provisional. It is not marked "Every page read" either; it says how many pages the score covers and how many were set aside, with a link to them and the reason for each. Only a page with no scanned result can be set aside, so a page with findings cannot be taken out of the score this way. Each step is in the score's history, the ledger and the audit log.

### Added

- **Set this page aside** and **Put this page back** on a page's report, for admins, with a required reason; a "Set aside by an admin" filter on the Pages list; the count beside the score on the overview, the record, the report, the Sites screen and the public summary (`pagesSetAside`). Scans do not visit a page that is set aside, and "Scan this page again" is refused for one until it is put back. `a11yblick status` prints the count.

## [0.1.1] - 2026-12-21

### Scoring

- **A site with pages that could not be read has a provisional score, not "Not scored"** (design §7.3; `scoring.whenPagesUnread`, which replaces `scoring.requireEveryPage`). Decided December 21, 2026, reversing the rule of the day before: on a site of 4,500 pages, 13 that would not load left the whole site without a figure, and nobody had anything to work from. The figure is now given over the pages that were read and marked **Provisional** wherever it appears (in amber, with the count and the reason in words), on the public summary too; a score for which every page was read is marked so, in green. The count links to the list of the pages that were not read and why. Per-page results, and so the pinned corpus results, are unchanged; a site that showed "Not scored" now shows a provisional figure. Setting `whenPagesUnread` to `"none"` keeps the old behaviour.
- **An address with a trailing slash and the same address without one are one page** (design §6.1; `crawl.slashTwinsAreOnePage`). Both were scanned and both counted, which doubled a scan's length and counted every such page twice. The first spelling a scan is offered is visited (the one already read, when only one was); the other is set aside, and a stored copy of it is retired at the end of the next full or incremental scan, once the kept page has been read. A site's page and check counts fall accordingly; its score changes only where the two copies had differed.

### Added

- **A page's own report** (`/pages/…`): what failed, in red, and what passed, in green, each with its mark and its word; what to fix; and **Scan this page again**, which reads the one page through the queue and updates its result, its issues and the site's score. "Check a page" remains for a look that changes nothing.
- **While a scan runs, the pages it could not read are listed as they happen**, in red, with each address and reason, beside the control that cancels the scan. While a scan prepares, it says what it is doing: reading robots.txt, reading each sitemap, setting duplicate addresses aside. The scan's notes count the duplicates set aside.
- **Copy this page's findings** on a page's report: everything found there as JSON on the clipboard, for an AI assistant or a ticket: the address, when it was scanned, each failure with its elements and how to fix it, what Alfa and axe-core each reported and by which of their rules, and the WCAG success criteria.
- **A progress bar on every navigation**, and a "Could not be read" filter on the Pages list.

### Fixed

- **Opening a page of a large site took seconds.** Two causes: `page_attempts` had no index by page (migration `0011`), and the page view worked out the whole site's page list to show one row. On a test site of 9,000 pages with three scans, opening a page went from about 3.5 seconds to under a millisecond on the server, and a turn of the Pages list from about 3.5 seconds to about 0.12.
- **An incremental scan always tries again a page its last attempt could not read**, where a page with an older good result and unchanged content could be skipped and go on being shown as failed.

## [0.1.0] - 2026-12-20

The first tagged release: a pre-release. Everything planned for v1 is built; v1.0 waits on the success criteria of design §19. From here each deploy is tagged, and the app shows its version (Status, Can I trust this?) where it said "development": the number is `instance.version` in `a11yblick.config.ts`, and every package.json carries it.

### Security

- **First red team and blue team audit** (December 20, 2026; `security/audits.json`, and the README). No critical or high finding; two medium and seven low, all fixed or mitigated here:
  - A sign-in lock is never longer than an hour (it doubled to a day, which let anyone who knew an address keep its owner out), and an admin can lift one (Admin → People).
  - The address sign-in returns to is resolved and must be on the app's own origin; `/\evil.example` no longer passes.
  - The public summary's switch, contact and chosen sites are kept in the accounts database, which the worker cannot open. Migration `0007` removes them from the scan database. **If you had turned the summary on, turn it on again** (Admin → Public summary).
  - Refused sign-ins write one audit row for an address in a window, not one for each request.
  - The app refuses a request over 256 KB before reading it (`instance.requestBodyKb`); Caddy refuses over 2 MB.
  - The public summary's kept copy is tied to its settings: a site taken off it is gone on the next request.
  - The origin check reads `Host` only; the Nginx configuration sets `X-Forwarded-Host` itself. **Nginx instances: add `proxy_set_header X-Forwarded-Host $host;`** (see `deploy/nginx-site.conf.template`).
  - Reading the System screen no longer marks notices as read; About reads only the sites the person may see; a sort that is not one no longer fails; scans take web addresses only; the public contact address takes an address and nothing more.

### Changed

- **The public summary's box of three figures fills its height.** They sat at the bottom under an empty space; they now run from top to bottom. The README is rewritten for what the app does now, with sixteen fresh screenshots.

- "Can I trust this?" says plainly that the two engines' results on the W3C's test pages grade the engines, not any website or this app, and that their misses are their makers' to fix.

- **The app is blue, as a11yblick.com is, and the public summary is laid out in the same tone**: the question in a block of the accent, the counts in an outlined box beside it, and the accent on scores, section labels and rules. A site's score now sizes itself to its column; it used to run under the next column on mid-width screens. The mark beside the name was nearly invisible in the app and is now the accent.

- a11yblick.com: blue in place of orange, and the home page now says plainly what this is: commercial-quality monitoring without the license fee, with a table of what an organization gets and what is left out on purpose. The accent marks the same few things on every page: the page you are on, each section's label, the figures, and the rule over each tile, column and audit.

- a11yblick.com is dark for everyone by default, as the app is; a "Light mode" button in the header switches it and the choice is remembered in that browser. It used to follow the device's setting.

### Scoring

- **A site is "Not scored" unless every page was read** (design §7.3; `scoring.requireEveryPage`). Before, the score was worked out over whichever pages a scan managed to read: a site with 3 of 35 pages read, after the scanner was restarted in the middle of its scan, showed 100. Now a page that could not be read and has no earlier result leaves the site without a figure, with the count and the reason for each page. Why: a score for part of a site says more than was measured. Per-page results, and so the pinned corpus results, are unchanged; a site's score can change from a figure to "Not scored" until its pages are read.

### Added

- **Every row of every table opens onto something.** A page's criteria, its engine comparison and its review items; each audit-log entry (the site, scan, finding, page or person it is about, and every entry of the same action); the score history under Answers for auditors; the one-page check; every table of the audit report. Each success criterion has an address on a site's Success criteria screen, which those rows open. The explanatory tables open too: a security finding onto the file it was in, a release gate onto the script that runs it, each row of the reconciliation table onto the test that holds it, and each part on the status page onto what it last reported. Links into the source read `instance.repository` and `instance.sourceBranch` (a11yblick.config.ts).

- **Every row of the sample reports opens onto something.** A finding opens to the WCAG 2.1 success criterion it breaks (linked to the W3C's explanation), each engine's own rule for it with a link and whether that engine reported it, what is wrong, how to fix it, and every element it is on with its snippet. A page opens to every criterion tested on it and every finding. Each engine's row opens to every check that engine failed, beside what the other said and what the score counted. All of it is written by `scripts/site-samples.ts` from a real scan.
- **A finding in the app opens with the WCAG 2.1 rule it breaks**, linked to the W3C's explanation, then both engines side by side: each one's own rule, linked to that engine's page for it, and whether it reported the finding on this site.
- **Wherever the score stands beside the two engines' figures in the app** (a site's overview, its record, the printed audit report), a line gives each as a fraction and says it is not an average.
- **The three figures are shown with their arithmetic.** The home page's example gives each as a fraction (112 of 145, 80 of 113, 98 of 131) and says why the combined score is not an average of the two engines' figures and can be higher than both: the engines test different criteria, so together they settle more checks.

- **The guided tour on the sample reports is gold**, frame and card, in both themes, in the manner of the tour on audit.icjia.app: the card in the page's own colors was easy to lose against the page.

- **The landing page's example box is filled and read from the sample scan.** It had an empty top half, and its figures were typed and had gone stale (11 open issues where the sample has 28). It now shows the score, each engine's own figure beside it, and the counts, all from `samples.json`.

- **Inviting someone says what happened, where you asked.** A refused invitation is said under its button, not at the top of the screen. One that was sent reads "Sent to … through the mail service", with the reminder that the person's mail system may still hold or refuse it, since the app cannot know. The link stays inside its box. A waiting invitation has **Send again**: a new link for the same person, role and sites, and the earlier one stops working.

- **More figures open onto what they count.** Status: each count of scans (running, waiting, paused, stalled, and the last day's) goes to a new list of those scans, each linked to its scan and site. Admin → Answers for auditors: the score, each engine's figure, the passed and failed counts, the pages, the completed scans and the ledger entries. The scan progress line on a site: the pages read, and each count of pages not read. The issues lists: pages and elements. Can I trust this?: the instance's counts open the sites they were counted over, and the test figures open the description of each test.

- **An audit report to print and sign**, for each site (Record → "Audit report, to print and sign"). A top sheet with the score, what the report is and is not, signature lines for the person who prepared it and the person who received it, and the newest scan-ledger entry about the site, with its hash; then the score with each engine's figure, every success criterion tested with the site's result, the criteria no software can test, every page with its result (and the reason for any page not read), the open findings and every scan. The top sheet prints on a page of its own. For those who may download reports, not auditors; each one made is in the audit log.

- **Invitations by email, when the instance has a Resend key** (`A11YBLICK_RESEND_KEY`, `A11YBLICK_MAIL_FROM`; `docs/install.md` §8). The link is still shown to the superadmin; with a key it is also sent to the person, with no tracking, and the People screen says whether it went. Without a key nothing is sent and nothing else changes. The key is given to the web container only.

- **Four roles** (design §10): Superadmin, Admin, Editor and Auditor. An admin does everything a superadmin does except manage people and their access, switch the public summary, lift a sign-in lock or delete a site. An auditor (the role that was called Viewer) reads everything on screen for the sites they are given and can no longer download CSV reports; the links are hidden and the server refuses. Accounts that were admins are superadmins. Accounts migration `0004`.

- Under a site's score: when it was last scanned, when the next scan is and whether it is a full or an incremental one, and **Scan now**, so a change can be checked without waiting for the schedule.
- The name and mark in the app's header lead to the project's home page (`instance.homepage`).

- **Each engine's own results, opened up** (a site's Record and Overview → any engine figure; `/sites/:id/engines`). For every check an engine failed, passed or could not decide: the success criterion, the page, what Alfa said, what axe-core said, what the score counts it as, and why the two differ. Where the two engines' figures are not the same, the Overview and the Record say so in a line of their own with a link to the checks.
- **Why a page was not read**, in plain words beside the scanner's own, on the Record, the Pages list, a scan and a page's history: the scanner was being restarted, the address does not resolve, a firewall answered, and so on.
- **Figures are links.** On the sites list, a site's Overview, its Record, Pages, Scans and Success criteria screens, each count opens what it counts.
- A page that fails because the scanner cannot reach its own egress proxy (during an update) is put back and tried again, `crawl.proxyRetries` times, instead of being recorded as failed. An update in the middle of a scan failed 32 of a site's 35 pages before this.

- **Contrast is measured where the engines could not decide** (design §5.9). For text over a picture, a gradient or a layer, which axe-core reports as "can't tell", the scanner now looks at the page as drawn and records the text colour, the background, the ratio, what WCAG asks, and a colour that would meet it. Needs review shows the measurement beside each item and can be narrowed to the ones that fall short. Every contrast item in Needs review is measured, whether axe-core could not tell or only Alfa's rule failed it. It is evidence for the reviewer: the item stays in Needs review and no score changes. Measurements appear after a site's next scan. Migration `0009`; `scanning.contrast` in `a11yblick.config.ts`. Text in an SVG (a chart's labels) is measured by its `fill`, which is what paints it.
- The status dot and the status page say **Operational**, **Degraded** or **Outage**.

- **The public summary can show every site**, including ones added later (Admin → Public summary → "Every site"), and the page refreshes itself every minute, so a site appears there as soon as it is added and its score as soon as it is scanned. A site with no score yet says so, and "Last checked" gives the time as well as the day.

- **A status dot in the header of every page**, signed in or not: green when everything works, yellow when the scanner is silent or a scan has stalled, red when the database or the app cannot be reached, always with the word beside it. It links to the status page.
- **The full status page for people who are signed in**: what is running and waiting, the last 24 hours of scans, and what each part last reported (uptime, memory, the scanner's last report, the size of the data, free disk, the ledger and its last checkpoint). Visitors still see only the three parts, up or down. An account limited to some sites sees the queue and the day's scans counted over those sites only; the server's own details are an admin's.

- **The latest changes, dated, on a11yblick.com's home page**: the newest three entries of this changelog and the day it last changed, with a link to the rest.

- **A guided tour of the sample reports** on a11yblick.com: "Show me around" frames each part in turn (the score, the two engines, the findings, the pages, the spreadsheet, the ledger) and says in two sentences what it is, for a reader who has never seen an accessibility report. The same six explanations are printed on the page for anyone who skips the tour. Keyboard and screen-reader operable; `/samples/?tour=start` opens it running.

- A mark beside the name at the top of every page, in the app and on a11yblick.com: the favicon's bar and square, with the square in the accent color.

- **Sample reports on a11yblick.com** (`/samples/`): the score with each engine's own figure, the findings by success criterion, every page, the full CSV to download, and two ledger entries as written, all from one real scan of the demo site (`node scripts/site-samples.ts`). The landing site does not scan pages for visitors.

- **The scan ledger.** What every scan finds on every page is now written once to a hash-chained, append-only record and kept for seven years (`retention.ledgerYears`), whatever happens to the site. The database refuses to change an entry; the web app keeps checkpoints of the newest hash where the scanner cannot reach; a verification recomputes every hash. Design §9.1 says what this does and does not protect against. It begins with this version: earlier scans are not in it.
- **Admin → Answers for auditors.** For a site: when it was first and last scanned, every score that was settled, every scan. The ledger, searched by site, kind, page address and date, with each entry's own content and hash, a CSV of exactly what is in the database, and a button that verifies the whole chain (the check is written to the audit log). And standing answers to the questions that come up every time, among them "why not Siteimprove?" and "how can I trust this when you built it?".
- **A status page** (`/status`) and a health indicator in every page's footer: the web app, the database and the scanner, working or down. Public when the public pages are on.
- Scrolling tables and code blocks can be reached and scrolled with a keyboard throughout the app.
- Nothing is wider than a phone's screen: four screens (Issues, Needs review, Can I trust this?, Admin → People) scrolled sideways at 320 and 390 pixels. Every main screen was checked in both themes at five widths, signed in and as a visitor.

- **Security audits, in three places from one file** (`security/audits.json`): the README, a **Security** page in the app (signed in) and [a11yblick.com/security](https://a11yblick.com/security/). Newest first, the newest open and the others folded, with a table of findings and mitigations. `pnpm audits:sync` writes the README; `pnpm audits:due` says whether a weekly audit is owed (code changed since the last one).
- **Technical details**, in the app and on a11yblick.com: the score, the engines, how a page is scanned, the gates every release must pass with their latest results, and how the software is built. It replaces About (`/about` goes there).
- **Public pages.** When an admin has turned the public summary on, "Can I trust this?" and "Technical details" are public too, with a shared navigation and a theme switch for visitors. A visitor's trust page shows what the test suite measured and none of the instance's own counts. Security stays behind sign-in.

- **Issues grouped by success criterion.** The Issues screen now lists issues under the WCAG criterion they fail, in WCAG's order, with the pages and elements each group covers and a link to the W3C's explanation; checks outside WCAG 2.1 A and AA are in a group of their own. Every issue clicks through to its pages and elements. The one sortable table is still there ("Show").
- **A full report as CSV**, for one site (with the Issues filters) and for every site at once (Sites screen): one row for each element on each page, carrying the site, the page address, the success criteria with their names and level, whether it counts toward the score, the issue, what is wrong, how to fix it, whose it is, the element, its HTML, which engine found it and when.
- **"Can I trust this?"**, in the main navigation. This instance's own counts, read when the page opens and again every ten seconds; what Alfa and axe-core each are, why they give different opinions and how they are reconciled; and what the accuracy gates last measured. No number on it is typed: `pnpm gates` writes `rule-map/proof.json`.
- **The engines behind the score.** A site's overview shows the score's failed checks by who found the failure: both engines on the same element, each on different elements, Alfa only, axe-core only. Counts, not a score per engine: the engines test different rule sets, so two scores would not be comparable (design §5.8).
- **a11yblick.com** (`apps/site`): the landing site, a "Can I trust this?" page, "What's new" (this file) and a page for site owners who find the scanner in their logs (the address in its user agent). Static, no packages, built by Netlify from `netlify.toml`, and only when something it is made from changes.
- **A public summary**, off until an admin turns it on (Admin → Public summary). One page, open without signing in, for managers, auditors and counsel: each chosen site's Automated WCAG 2.1 AA score, large, with how it has changed, the pages tested and the date of the last check; what the two engines are, with Siteimprove's own statement that Alfa powers its accessibility product and links to both engines' sources; and who to contact for the detail. It shows no finding, page address, count of issues or download, and everything else still needs a sign-in. The admin chooses which sites are on it and whose name and address it gives.
- **A site's record** (Record, in each site's navigation): one page to print or save as a PDF, with the score, what each engine reports alone, every scan newest first, every page with its address and result, the open findings under their success criteria, and how it was measured and what it does not show.
- **Each engine's own figure.** A site's overview and record show what Alfa alone and axe-core alone report, beside the combined score and never in its place. This reverses an earlier decision (design §5.8, with the reason).
- Screenshots in the README.

- **The web app** (`apps/web`, Nuxt 4 and Nuxt UI 4), replacing the placeholder. Screens: Sites (add a site, each site's score, trend, open issues, last scan, next scan, and a scan in progress with pages done and time left), site overview (the one Automated WCAG 2.1 AA score set large, what it counts, what it leaves out, fix-first list with points gained, levels A and AA, what each engine found), success criteria, issues, issue (what is wrong, how to fix it, where, decisions), pages, page (Alfa and axe-core side by side with each difference explained), scans, needs review, settings (schedule, scope, limits, robots.txt, delete), check a page, admin (people and invitations, audit log, system), account, About the score. Swiss-style, dark by default, light and match-system themes.
- Sign-in, first-run setup by a one-time link printed in the web container's log, accounts by invitation only, roles (admin, editor, viewer) and per-site access. Every route needs a session except sign-in, invitation acceptance, setup and `/health`. CSRF protection, a content security policy with per-request nonces, and an audit log entry for every change.
- Live scan status in the browser over server-sent events.
- CSV downloads of issues, occurrences, pages and success criteria, as filtered and sorted on screen.
- **Self-scan gate:** `pnpm gates` now builds the app and scans 22 of its own screens in both themes with both engines; any automated A/AA failure fails the gate.
- `a11yblick admin create --email … --name …`, for when nobody can sign in. `a11yblick backup` also copies the accounts database.
- Plain names for the 45 checks only Alfa has.
- The worker raises an alert when an engine reports a rule the rule map does not know.
- `scanPage` accepts cookies, for scanning screens behind a sign-in the operator owns.

- Design document (`docs/design.md`), Draft 3: v1 cut line, precise scoring and issue lifecycle, page status and block detection, security model with egress proxy, content/code labels, accuracy program with W3C ACT test cases and recorded pages, and permanent reconciliation of the Alfa and axe-core engines.
- Phase 0 kickoff prompt (`docs/kickoff-phase-0.md`).
- README, MIT license, third-party notices, security policy, contributing guide, agent guide.
- Social preview image (`.github/assets/og-image.png`).
- Node 24 pin (`.nvmrc`), `.gitignore`, `.editorconfig`, Prettier config, Dependabot config.
- **Phase 0 (engine spike).**
  - `packages/scan-core`: rendering with fixed emulation, stabilization, page status and block detection, both engines (Alfa 0.121.0, axe-core 4.14.1) behind one interface, node identity by canonical path, normalization, merge and reconciliation, fingerprints, snippets redacted at capture, content/code labels, scoring (formula 1).
  - `packages/cli`: `a11yblick scan <url>`, `scan --har <file>`, `record <url>`.
  - `rule-map/`: canonical checks named after W3C ACT rules, the derived rule map with an unmapped-rule report, overrides with reasons, and the first ACT-based rule-trust table.
  - `corpus/`: W3C ACT test-case runner (pinned to one commit of the W3C repository), 24 trap pages with done-right twins and designed truths, and the recorded-page runner (recordings and verdicts to be supplied by the maintainer). `pnpm corpus` runs all three and writes `docs/phase-0-report.md`.
  - **Alfa and axe-core side by side.** Every page result carries each engine's own outcome per criterion, whether the two are identical, and for each difference what it is and how to reconcile it. The CLI prints it; the report has a section for it. Outcomes and counts only: there is still one score.
  - **Single-page apps.** The scan waits for the page's own requests before testing, so a page that is an empty shell until its API answers is scanned with its content. Recordings are made after the same wait, and a replayed API call whose body carries a timestamp is answered from the closest recorded body. Each result says how many requests were still open, approximated, or unanswered.
  - Stabilization also scrolls the page through once (lazy content) and fires timers due in the next five seconds before the engines run, and stored results are sorted, so the same page gives the same result every time.
  - Unit tests (Vitest), including Chromium-backed tests for redaction, node identity, hydration and replay.
- **Phase 1 (data model, single-site scan, gates).**
  - `packages/db`: SQLite through Node's built-in driver (WAL), numbered forward-only migrations, backup. Sites, scans, pages, attempts, results, checks, issues, occurrences, review items.
  - **Issue lifecycle** (design §8): an occurrence is `fixed` only when its page was scanned again successfully and it was not there; a page that failed, was blocked, was unstable or was not visited changes nothing; a page that is gone moves its occurrences to `page-gone`; a defect that comes back reopens its issue as `regressed`; an element that only moved is the same occurrence. A reviewer's false positive leaves the score and is counted beside it.
  - `a11yblick scan-site --sitemap <url> --max <n>`: scans a site one page at a time into the database. Scanning again creates no duplicates.
  - Sitemap reader (indexes, gzip, plain lists) and URL normalization. It reads sitemap files only from the site's own host, refuses private and local addresses unless the site is declared local, connects to the address it checked, caps the response at 50 MB while streaming, and parses in linear time.
  - `packages/module-api`: the module contract, a harness in which a module cannot change a score or stop a scan, and a dummy module.
  - **Gates** (`pnpm gates`, and in CI): ACT conformance and rule trust, trap truths, score ledger, legal basis, lifecycle, grouping. The **score ledger** pins every corpus result and the trust table; a change fails until re-blessed with a written reason, logged in `corpus/ledger/log.md`. The ACT run no longer rewrites `rule-map/trust.json` by itself.
  - GitHub Actions workflow running typecheck and all gates.
- **Phase 2 (worker, crawler, queue, network safety, compose).**
  - `apps/worker`: crawler (sitemaps, link following, scope patterns, depth and page caps, robots.txt per RFC 9309 with a recorded admin override), full, incremental and URL-list scans, the queue rules of design §6.3, calendar schedules, live status with pages per hour and time left, stall detection, pause and alert when more than 10% of pages are blocked, cancel, browser recycling, and resume after the worker is killed.
  - `apps/egress-proxy` and `packages/net-policy`: the worker's only way out. Names are resolved by the proxy, every address is checked, and the connection goes to the address that was checked; private, loopback, link-local, carrier-grade NAT and metadata addresses are refused, including redirects, subresources, WebSockets and DNS rebinding.
  - `apps/demo-site`: an invented library site with planted, known issues, for checking an installation end to end.
  - `deploy/`: one Dockerfile, compose files for Caddy or an existing Nginx, a demo profile. The worker's network is isolated from the internet and from the host; the worker has no capabilities, a read-only file system and no secrets, and proves Chromium's sandbox is on before it scans.
  - `./rebuild.sh`: the one update command (preflight, backup, pull, build, start, health check, return to the previous images on failure).
  - `a11yblick status` and `a11yblick backup`.
  - Accounts database (`packages/db/src/auth.ts`), separate from the scan data and out of the worker's reach: Argon2id passwords checked against a list of breached ones, sign-in limits per address and per account with lockout, sessions with idle and absolute lifetimes, roles and per-site access, copy-link invitations, the one-time setup token, audit log.
- Design: admins add and delete sites in the app, with no outside party involved (§10.2, §11.2).
- Design: every site shows when it was last scanned, when the next scan starts, and while a scan runs, its progress and estimated time left (§6.4, §11.2).
- Design: `./rebuild.sh` is the one update command, building on the server, with a backup first and a return to the previous images if the health check fails; no process manager and no automatic deploys (§13.2).
- Design: both engines' results are shown side by side with differences explained (§5.8); stabilization additions (§5.1, §5.3).
- **Retention.** Page-by-page results are kept for each site's ten most recent scans (`A11YBLICK_KEEP_SCANS`); older scans keep their date, counts and score, and the Scans screen says their page record is no longer kept. A page's newest result is never pruned, because the score is made of those. Finished spot checks go after 7 days, alerts 90 days after someone saw them. Scores, trends, issues, occurrences, review decisions and the audit log are kept for good. Twenty scans of a test site leave the database the size it was after eleven, with the score unchanged.
- **A picture of each scanned page** (design §5.6), taken after both engines have finished, with the failing elements outlined and numbered. Form fields, email addresses and phone numbers are blocked out before it is taken. The page screen shows it whole and says which number each element is; an issue's screen shows the part around one element. One JPEG for each page, replaced at each scan, beside the database; served only to people who may see the site. `A11YBLICK_SCREENSHOTS=0` turns them off. Asking for a picture changes nothing else in a page's result. The blocks are drawn in the browser's top layer, above an open dialog; frames and editable regions are blocked out too, and an address split between elements is still found. If the blocks cannot be shown to be on top, no picture is taken. The web app reads a picture only if it is a plain JPEG file inside the pictures folder: it follows no link out of it.
- `a11yblick restore --from <backup>`: checks the file, puts it back with the accounts copy taken with it, keeps what was there beside it, and refuses while the worker is running. A worker that stopped in good order says so, so `stop` then `restore` needs no waiting.
- `a11yblick doctor`: looks at the databases, migrations, worker, stuck scans, alerts, admin accounts, backups and free disk, changes nothing, and prints the command for each problem, including how to get back from an update that changed the database and was then rolled back.
- `deploy/sentinel.sh`, for a weekly cron job: the live instance scans the stack's demo site and must find exactly the planted issues; the TLS certificate must have more than 14 days left; `doctor` must be clean.
- Documents: `docs/install.md` (both compose variants, firewall, first sign-in, settings), `docs/operations.md` (update, backup, restore, a failed update, WAF allowlisting, the sentinel, what is kept), `docs/runbook.md` (each alert and symptom), `docs/if-the-maintainer-is-unavailable.md`, `docs/guide-for-editors.md`.

- **Recorded-page corpus:** ten pages chosen from icjia.illinois.gov's sitemap to cover its page types (two share a template) and two static U.S. federal pages, each recorded once and scanned from the recording. The determinism gate is now active: 12 of 12 pages give the same result over five runs. The verdict files are empty until a person fills them in, so the verdict gate is not active yet.

### Scoring

- **Formula version 2: 100 is kept for no failures.** A site with one failed page-and-criterion pair in 2,000 used to round to 100.0. A score with any failure in it now shows at most 99.9. No pinned trap result changed. The site score, the page score and "points if fixed" now all use the one formula in `scan-core`.
- **Issues found on `html`, `head` or `body` have new fingerprints.** Their stored snippets no longer copy the element's contents (which are the whole page), so the same defect on these elements is now one issue across pages, and stays the same issue from scan to scan. Ledger re-blessed with the reason; no score, status or criterion outcome changed.
- Decided, and left as it was: a failure of an ARIA attribute check that only Alfa reports is shown and not scored (design §5.8).

### Fixed

- The determinism gate failed about one run in three on a recorded page, for a reason that was not a scan result: the list of requests a replay could not answer from its recording depends on when analytics timers fire. That list is no longer part of what two runs are compared on.
- **No HTTPS site could be scanned through the egress proxy.** The worker's own requests for `robots.txt` and sitemaps opened a tunnel through the proxy and then did not use it: Node ignored the connection it was handed and looked the site's name up itself, which the worker's network (rightly) cannot do. `robots.txt` then counted as unreadable and nothing was crawled: a scan "completed" with 0 pages. Found by the first real site on a server; the demo site is plain HTTP and never took this path. A test now requests a host name that cannot be resolved, through a tunnel.
Found by the first real recorded pages:

- A page whose scripts add a stylesheet to the head on some loads and not others gave a different element count and snippet from run to run. What the head holds is no longer counted or copied.
- A page that numbers its generated ids as it draws (`table1-h0` on one load, `table2-h0` on the next) looked changed to the incremental pre-check every time. The content hash now takes ids by their order, and still sees a reference that moves to another element.
- Replaying a recording that holds a request which was never answered (a script the other server refused) hung until the page-load limit, and the page was reported `failed`. Such a request now fails at once, as it did when recorded.
- **A fresh clone could not scan a page.** `.gitignore` hid `packages/scan-core/data/block-markers.json`, so the file was never committed; it existed only on the machine the project was written on. Found by the first install on a real server, where every page ended as `failed`.
- Requests a recording cannot answer are listed by address without the query string, where statistics calls put a random number.

### Security

- A live status stream re-reads the account on every tick: disabling an account, or taking a site away from it, ends or narrows a stream that is already open.
- Five wrong "current password" tries on the account screen within 15 minutes end every session of the account, and the password cannot be changed until the tries have run out with time. Tries are counted before the password is looked at, so sending many at once gains nothing. Each is in the audit log.
- `restore` signs everyone out and withdraws open invitations, so a session ended or an invitation withdrawn since the backup does not work again; it says that account changes made since the backup are undone.
- A site's number is never given to another site, so access granted to a deleted site cannot come to mean a new one. Access can no longer be granted to a site that is being deleted.

### Changed

- **A shared look** with audit.icjia.app and accessibility.icjia.app, so that moving between them is easy: Archivo and Archivo Black in place of Inter, near-black pages, thick rules, tracked capital labels. Layout and wording are unchanged.
- **`a11yblick.config.ts`, at the top of the repository, is now the single place every port, path, limit and default is set**, each with its explanation: ports, container memory, database paths, scan waits and page limits, crawl caps, sign-in and session rules, retention, module limits, and the list of settings an instance may put in `deploy/.env`. The code reads it directly. The files that cannot (compose files, Dockerfile, `rebuild.sh`, Caddy and Nginx configuration, `deploy/.env.example`, commands quoted in the documents) are written from it by `pnpm config:sync`, and a test fails when any of them is out of step. No value changed in the move.
- **The app's port on the server is 5150 by default, not 3000**, which other programs often take. It still listens on `127.0.0.1` only; `A11YBLICK_PORT` changes it. An instance that already proxies to 3000 needs the new port in its Nginx configuration (or `A11YBLICK_PORT=3000` in `deploy/.env`).
- The one-time setup link is printed with the instance's own address. With the Nginx variant it said `localhost:3000`, because the domain was not passed to the web container.
- The web image is built in its own stage; the build tools stay out of the images that run.
- The demo site can listen on one address (`DEMO_HOST`).

