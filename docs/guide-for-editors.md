# a11yblick for content editors

For people who write and maintain pages, not code. It takes about ten minutes to read.

## Contents

1. What the number means
2. What it does not mean
3. Finding what is yours to fix
4. Fixing an issue, and seeing that it worked
5. When the scanner is wrong
6. Needs review
7. Words used in the app

## 1. What the number means

Each site has one number: the **Automated WCAG 2.1 AA score**, out of 100.

Every page that was scanned is tested against each accessibility requirement a machine can test (WCAG 2.1, levels A and AA). Each test is counted as passed, as failed, or as waiting for a person while a question about it is open. The score is the tests that passed, out of all three, over all the scanned pages: the share confirmed as passed. If a site has 100 pages and 30 testable requirements, that is up to 3,000 tests; if 2,700 pass, 100 fail and 200 wait, the score is 90. When the 200 are looked at and judged a pass, it is 96.7, if an engine had passed each of them. A test that no engine could pass is left out of the figure once a person has settled it. Beside the score, the app says how many wait.

So one missing image description on one page costs very little, and a mistake in the site's template that appears on every page costs a lot. That is why fixing what is in the template matters most, and why the list on the site's first screen is called **Fix first**.

## 2. What it does not mean

- **It does not say the site is accessible.** A machine can check that an image has a description; it cannot tell whether the description is any good. It cannot check that a page works with a keyboard, that captions are accurate, or that instructions make sense. A person has to. A high score means the machine-testable part is in good order.
- **It is not about the whole site**, only the pages that were scanned. The overview says how many, and which were left out and why.
- **It will not go up because a page broke.** If a page could not be loaded, its problems stay open and its last good result keeps counting.

## 3. Finding what is yours to fix

Open the site, then **Issues**. Set **Whose** to "Likely content". These are problems inside the part of the page that editors write: images without descriptions, headings out of order, links that say "click here", tables without headers. "Likely code" problems are in the template or the site's software, and go to whoever maintains that.

"Likely" is a guess from where the problem is on the page. If something is labelled wrongly, it is still the same problem; pass it to the right person.

Sort by **Points if fixed** to see what helps the score most, or by **Pages** to see what is most widespread. Each issue opens to a page that says, in plain words, **what is wrong**, **how to fix it**, and **where**: every page it is on, the exact element, and a picture of the page with that element outlined.

You can download any list as a spreadsheet (the solid buttons marked **CSV**) to share or to work through.

## 4. Fixing an issue, and seeing that it worked

1. Fix the page in your content system and publish it.
2. In a11yblick, open the site and choose **Check a page**. Paste the page's address. In under a minute it tells you what is still there, what is gone, and anything new.
3. That check is only a look. The issue is recorded as **fixed**, and the score moves, when the next scan of the site completes. Scans run on a schedule; an editor can also press **Only what changed (incremental)** on the site's overview, which reads new pages, pages whose content changed, pages the last scan could not read and pages with an old result. After a repair in a shared header or footer, press **Scan now (full)**: an incremental scan does not notice a change made only there.

If an issue you fixed comes back later, it is labelled **Came back**. That usually means an old version of the content was published again, or a template was changed.

## 5. When the scanner is wrong

It sometimes is. Marking that is an admin's, because it takes a failure out of the score. As an editor, write a note on the issue saying why, and tell an admin. An admin opens the issue and, under **Your decision**:

- **Mark it a false positive** if the page is right and the scanner is mistaken. Say why in a sentence. The issue leaves the score, and is counted on the overview as a decision made by a person, with your name, so anyone can check it later.
- **Acknowledge it** if it is real but cannot be fixed yet. Nothing about the score changes; it is just marked as known.

Both can be withdrawn.

## 6. Needs review

Two different scanning engines test every page. Mostly they agree. When one is unsure, or they cannot tell at all (text over a photograph, for instance, where contrast depends on the picture), the result is not counted as a failure, and not as a pass yet. It goes to **Needs review** for a person to look at and judge **Pass** or **Fail**. Your verdicts are recorded with your name, the date and the time. Until every question about a check is judged a pass, that check counts as not yet passed, which lowers the score. Verdicts never turn a failed test into a passed one. But a page or site with anything left in Needs review about WCAG 2.1 A or AA, or anything a person judged a **Fail**, cannot show 100: 100 means nothing is left to do. The score rises as checks are settled, with no new scan, and once every question is judged a **Pass**, no test fails and every page was fully read, it is 100.

Where many elements are built the same way, one verdict can cover them all: look for the "Pass" panels above the list. Everything approved, with who and when, is listed under **Manual approvals**.

A long list is quicker by question. At the top, **What is waiting, by question** shows how many elements and pages each question is about. Where the answer depends on how a thing is built and not on what it says, many can be passed at once: contrast that measured well enough (the lowest ratio at any pixel behind the words, with both colors as they are drawn), links that show only a symbol, and keyboard focus. For keyboard focus, one button passes everything the pictures show changing clearly. The rest are in groups built the same way: look at one on the page, then pass the group. All of them can be taken back. If a later scan finds something that speaks against a pass you gave to many, those items come back when that scan is finished, and each says who had passed it and when.

## 7. Words used in the app

| Word | Meaning |
|---|---|
| Success criterion | One numbered requirement of WCAG, such as 1.1.1 "Non-text Content" |
| Level A, AA | How basic a requirement is. A and AA are what the law generally asks for; both count toward the score |
| Not required for AA | A finding about something outside WCAG 2.1 A and AA (AAA, WCAG 2.2 or a best practice). It never counts, and is seen only if the site's settings ask for it (Settings, Which guidelines to show) |
| Open / Fixed / Page gone | Still there at the last scan / no longer found by a completed scan / the page itself no longer exists |
| Alfa, axe-core | The two engines. An issue page says which found it; when both did, it is very likely real |
| Third engine, IBM Equal Access | A checker that tests each page again after the other two. It never makes a test pass or fail. What only it reports waits in Needs review, and the page cannot score 100 until a person has looked at it |
| Full scan / incremental scan | Every page / only new and changed pages, pages the last scan could not read, and pages with an old result |
| Scanned, Failed, Blocked, Unstable | What happened to a page: read properly / did not load / a firewall refused the scanner / the page never stopped changing. Only "Scanned" pages are scored |
