// What is wrong and how to fix it, in plain words, for the checks in
// the rule map (packages/db/test/help.test.ts fails when one has none). Written for this project; nothing here is taken from a commercial
// product. A check without an entry gets its title and the public W3C or
// engine documentation for its rule.

export interface Help {
  title: string;
  wrong: string;
  fix: string;
  /** where to read more: the W3C's ACT rule where there is one */
  url: string;
}

const HELP: Record<string, { wrong: string; fix: string }> = {
  "image-alt": {
    wrong: "An image has no text alternative, so a screen reader announces nothing useful for it, or reads out its file name.",
    fix: "Give the image an alt attribute that says what the image tells a sighted reader. If the image is only decoration, give it an empty one: alt=\"\".",
  },
  "image-alt-file-name": {
    wrong: "The image's description is only a file name, such as \"Mock Trial Flyer.jpg\". Someone who cannot see the image hears the file name and nothing of what the image says.",
    fix: "If the image shows a date, a place or other details, type them on the page as text beside it, and give the image a short description of what it is. If it is no longer needed, such as a flyer for a past event, delete it.",
  },
  "image-of-text": {
    wrong: "This image has a lot of text in it, and most of that text is not on the page. Someone who cannot see the image gets only its short description, or nothing.",
    fix: "Type the details on the page as text beside the image: the date, the time, the place, how to register and who to contact. Or delete the image, or the whole item if the event is over. If the page already gives everything that matters in other words, pass it.",
  },
  "image-not-read": {
    wrong: "The scanner could not read the text in this large image, so nobody has compared it with the page. That is not a failure: the image may hold no text at all, or the page may already say the same.",
    fix: "Look at the image. If it holds no text that matters, or the page says the same in text, pass it. If it holds details that are not on the page, type them on the page beside the image, then scan again.",
  },
  "closed-part": {
    wrong: "A script has closed this part of the page, as chat boxes and other add-ons sometimes do. None of the engines can look inside it, so nothing in it has been tested. That is not a failure. If the element shown is the whole page, the page was too large to be searched for such parts.",
    fix: "Try it by hand: reach every control in it with the Tab key, check that the focus can be seen, and listen to it with a screen reader. If it works, pass it. If it does not, fail it, and ask whoever supplies it for an accessible version.",
  },
  "too-wide": {
    wrong: "In a window 320 pixels wide, this is wider than the window. That is what a person sees who enlarges the page to 400% on an ordinary screen, or reads it on a small phone. They have to scroll sideways to read it, or the part past the edge is cut off. WCAG 1.4.10 allows that only for what needs its width to be understood, such as a data table, a map or a diagram. If the element shown is the whole page, the check did not finish, or the page runs from right to left, which the check cannot measure.",
    fix: "Open the page in a window 1,280 pixels wide and enlarge it to 400%. If it is a data table, a map or a diagram, and the text around it fits the window, pass it. If it is text, a heading, a menu or a form, it is a failure: let it wrap, give it a width of 100% at most, and let long words break (overflow-wrap: break-word). A wide table is easier to use in a box of its own that scrolls.",
  },
  "colour-pair": {
    wrong: "The page sets the color of this text and no background behind it, or a background and no color for the text. Some people set colors of their own in the browser, white text on black for example, because they cannot read others. Where a page replaces only one of the two, the text can become as dark, or as light, as what is behind it. The element shown is the first such text on the page; there can be more. If the element shown is the whole page, the check did not finish and a person is asked instead.",
    fix: "Set both in the page's style sheet, on the body element: body { color: #000; background-color: #fff; }, with the colors the page already shows. It then looks the same as before, and one change usually corrects every page of the site.",
  },
  "link-typeface": {
    wrong: "This link stands in a sentence and is not underlined. It differs from the words around it in color, and otherwise at most in its typeface or the space around it. The two colors are close (less than 3 to 1). Someone who does not see colors well may not notice that it is a link. If the element shown is the whole page, the check did not finish.",
    fix: "Look at the link as if in black and white. If it can plainly be told from the words around it, for example by typewriter letters, pass it. If not, it is a failure: underline the links in the text.",
  },
  "input-image-alt": {
    wrong: "An image used as a button has no text alternative, so the button has no name.",
    fix: "Add an alt attribute to the image button that says what the button does, such as \"Search\".",
  },
  "svg-img-alt": {
    wrong: "An SVG presented as an image has no accessible name.",
    fix: "Give the SVG a <title> as its first child, or an aria-label. If it is only decoration, hide it with aria-hidden=\"true\".",
  },
  "object-alt": {
    wrong: "An embedded object has no text alternative.",
    fix: "Give the object an accessible name with aria-label or a title attribute, and put fallback content inside it.",
  },
  "link-name": {
    wrong: "A link has no text a screen reader can announce: it is empty, or holds only an image or an icon with no alternative.",
    fix: "Put text in the link that says where it goes. For an icon or image link, add alt text to the image or an aria-label to the link.",
  },
  "button-name": {
    wrong: "A button has no name a screen reader can announce.",
    fix: "Put text in the button. For an icon-only button, add an aria-label that says what it does.",
  },
  "form-label": {
    wrong: "A form field has no label, so someone using a screen reader does not know what to type in it. A placeholder alone is not enough for people who need the label to stay visible.",
    fix: "Add a <label> whose for attribute matches the field's id. Where a visible label is not possible, use aria-label or aria-labelledby.",
  },
  "frame-title": {
    wrong: "An iframe has no name, so a screen reader cannot say what it contains.",
    fix: "Add a title attribute to the iframe that describes its content, such as \"Map of our office\".",
  },
  "frame-title-unique": {
    wrong: "Two iframes have the same name but hold different things.",
    fix: "Give each iframe a title that tells it apart from the others.",
  },
  "page-title": {
    wrong: "The page has no title, or an empty one. The title is the first thing a screen reader says and what a browser tab shows.",
    fix: "Add a <title> in the page's head that names this page, and the site.",
  },
  "html-has-lang": {
    wrong: "The page does not say what language it is in, so a screen reader may read it with the wrong pronunciation.",
    fix: "Add a lang attribute to the <html> element, such as lang=\"en\".",
  },
  "html-lang-valid": {
    wrong: "The page's lang attribute is not a valid language code.",
    fix: "Use a valid code on the <html> element, such as \"en\" or \"es\".",
  },
  "html-xml-lang-mismatch": {
    wrong: "The page's lang and xml:lang attributes name different languages.",
    fix: "Make the two agree, or remove xml:lang.",
  },
  "valid-lang": {
    wrong: "A lang attribute on part of the page is not a valid language code.",
    fix: "Use a valid language code, or remove the attribute if the text is in the page's own language.",
  },
  "color-contrast": {
    wrong: "Text does not stand out enough from its background. People with low vision, and anyone in bright light, may be unable to read it.",
    fix: "Darken the text or change the background until the contrast ratio is at least 4.5 to 1, or 3 to 1 for large text (24 px, or 18.66 px bold).",
  },
  "empty-heading": {
    wrong: "A heading has no text. Screen reader users move through a page by its headings; an empty one is a dead end.",
    fix: "Put the heading's text in it, or remove the element if no heading is meant there.",
  },
  "duplicate-id": {
    wrong: "Two elements share one id. Labels and ARIA references that point at that id may land on the wrong element.",
    fix: "Make each id on the page unique.",
  },
  bypass: {
    wrong: "The page gives keyboard users no way past its repeated blocks (header, navigation) to the main content.",
    fix: "Add a \"Skip to main content\" link as the first focusable thing on the page, and mark the main content with <main>.",
  },
  "meta-viewport": {
    wrong: "The page stops people from zooming in.",
    fix: "Remove user-scalable=no and any maximum-scale below 2 from the viewport meta tag.",
  },
  "meta-refresh": {
    wrong: "The page refreshes or redirects itself on a timer, which can take the page away while someone is still reading.",
    fix: "Remove the timed meta refresh. Redirect on the server, or let the reader choose when to reload.",
  },
  "aria-allowed-attr": {
    wrong: "An element has an ARIA attribute that its role does not support, so assistive technology gets information it cannot use.",
    fix: "Remove the attribute, or give the element a role that supports it.",
  },
  "aria-valid-attr": {
    wrong: "An attribute that starts with aria- is not a real ARIA attribute. It is often a misspelling.",
    fix: "Correct the attribute's name.",
  },
  "aria-valid-attr-value": {
    wrong: "An ARIA attribute has a value it cannot take, such as a reference to an id that is not on the page.",
    fix: "Give the attribute an allowed value, and make sure any id it names exists.",
  },
  "aria-required-attr": {
    wrong: "An element has a role that needs certain ARIA attributes, and one is missing. A checkbox role without aria-checked, for example, has no state.",
    fix: "Add the attributes the role requires, or use the native HTML element, which has them built in.",
  },
  "aria-required-children": {
    wrong: "An element's role needs particular child roles, and they are not there: a list with no list items, for example.",
    fix: "Give it the children its role requires, or change the role.",
  },
  "aria-required-parent": {
    wrong: "An element's role only makes sense inside a particular parent role, and it is not inside one: a tab outside a tab list, for example.",
    fix: "Put the element inside the parent its role requires, or change the role.",
  },
  "aria-hidden-focus": {
    wrong: "Something hidden from screen readers with aria-hidden can still take keyboard focus. Focus lands on something that is not announced.",
    fix: "Take the focusable elements out of the tab order (tabindex=\"-1\", or disabled), or remove aria-hidden.",
  },
  "role-valid": {
    wrong: "A role attribute holds a value that is not a real ARIA role.",
    fix: "Use a valid role, or better, the native HTML element for the job.",
  },
  "nested-interactive": {
    wrong: "An interactive control sits inside another one, such as a link inside a button. Screen readers and keyboards handle this unpredictably.",
    fix: "Separate the two controls so that neither is inside the other.",
  },
  "scrollable-region-focusable": {
    wrong: "A part of the page scrolls, and a keyboard user cannot reach it to scroll it.",
    fix: "Add tabindex=\"0\" to the scrolling element, with role=\"region\" and an aria-label that says what it is. For a code block or a wide table this is best done once, in the template.",
  },
  "frame-focusable-content": {
    wrong: "An iframe with interactive content has been taken out of the tab order, so keyboard users cannot reach what is in it.",
    fix: "Remove the negative tabindex from the iframe.",
  },
  "label-in-name": {
    wrong: "A control's visible label is not part of its accessible name. Someone using voice control says the words they see, and nothing happens.",
    fix: "Make the accessible name start with, or at least contain, the visible text. If aria-label says something else, change it or remove it. If what is visible is only a symbol, such as an arrow, wrap it in <span aria-hidden=\"true\">, remove the aria-label, and put its words in the control as visually hidden text (a class such as sr-only).",
  },
  "autocomplete-valid": {
    wrong: "A field's autocomplete attribute has a value browsers do not recognise, so they cannot fill the field in.",
    fix: "Use one of the standard autocomplete values, such as \"email\", \"given-name\" or \"tel\".",
  },
  "video-caption": {
    wrong: "A video has no captions, so people who are deaf or hard of hearing miss what is said.",
    fix: "Add captions as a <track kind=\"captions\"> or through the video player's caption feature.",
  },
  "audio-alternative": {
    wrong: "An audio recording has no transcript.",
    fix: "Publish a transcript next to the audio.",
  },
  "no-autoplay-audio": {
    wrong: "Sound starts playing on its own for more than three seconds, talking over a screen reader.",
    fix: "Do not autoplay, or give a control at the top of the page that stops the sound.",
  },
  "identical-links-same-context": {
    wrong: "Several links have the same text but go to different places, such as a row of \"Read more\" links.",
    fix: "Make each link's text say where it goes, or add the difference with aria-label.",
  },
  "td-headers-attr": {
    wrong: "A table cell's headers attribute points at something that is not a header cell in the same table.",
    fix: "Point headers at the ids of the right <th> cells, or remove it and use scope on the header cells.",
  },
  "th-has-data-cells": {
    wrong: "A table header cell heads no data cells, which usually means the table's structure is not what its markup says.",
    fix: "Check the table's rows and columns, and use scope=\"col\" or scope=\"row\" on its headers.",
  },
  "summary-name": {
    wrong: "A <summary> element has no text, so the control that opens the details has no name.",
    fix: "Put text in the summary that says what it opens.",
  },
  "focus-visible": {
    wrong: "A control shows no sign when it has keyboard focus, so a keyboard user cannot see where they are.",
    fix: "Do not remove the focus outline. If the default is replaced, replace it with a focus style that is plainly visible.",
  },
  "orientation-lock": {
    wrong: "The page is locked to portrait or to landscape by its styles.",
    fix: "Remove the rotation applied by an orientation media query, so the page works either way up.",
  },
  "inline-spacing": {
    wrong: "Text spacing is set with !important in a style attribute, so readers who need wider spacing cannot apply their own.",
    fix: "Remove !important from letter-spacing, word-spacing and line-height in style attributes.",
  },
  "alfa-sia-r111": {
    wrong: "A link, button or field is smaller than 44 by 44 pixels, so it is easy to miss with a finger, a tremor or a head pointer. This is level AAA advice.",
    fix: "In the CSS, give the control min-width: 44px and min-height: 44px, or add padding until it is that size. Links inside a sentence are exempt. Start with menus, icon buttons and pagers: one shared style usually fixes many pages.",
  },
  "alfa-sia-r113": {
    wrong: "A link, button or field is smaller than 24 by 24 pixels and sits too close to another, so the wrong one is easily pressed. This is a WCAG 2.2 criterion.",
    fix: "Give the control min-width: 24px and min-height: 24px, or add margin so that a 24-pixel circle centred on it touches no other control.",
  },
  "axe-target-size": {
    wrong: "A link, button or field is smaller than 24 by 24 pixels and sits too close to another, so the wrong one is easily pressed. This is a WCAG 2.2 criterion.",
    fix: "Give the control min-width: 24px and min-height: 24px, or add margin so that a 24-pixel circle centred on it touches no other control.",
  },
  "alfa-sia-r21": {
    wrong: "A role attribute holds no real ARIA role, so it is ignored.",
    fix: "Correct the spelling of the role, or remove the attribute and use the native HTML element for the job.",
  },
  "alfa-sia-r22": {
    wrong: "A video has no captions, so people who are deaf or hard of hearing miss what is said.",
    fix: "Add a caption file with <track kind=\"captions\" srclang=\"en\" src=\"…\">, or turn on captions in the video player and correct the automatic ones.",
  },
  "alfa-sia-r23": {
    wrong: "An audio recording has no transcript.",
    fix: "Publish a transcript on the page, or link to it right next to the player.",
  },
  "alfa-sia-r24": {
    wrong: "A video has no transcript that covers both what is said and what is shown.",
    fix: "Publish a transcript next to the video that includes the speech and describes what happens on screen.",
  },
  "alfa-sia-r25": {
    wrong: "A video shows something that its sound does not say, so people who cannot see it miss it.",
    fix: "Add an audio-described version, or have the speaker say what is on screen.",
  },
  "alfa-sia-r26": {
    wrong: "A silent video is not marked as a version of text that is on the page.",
    fix: "Label the video as an alternative to the text beside it, or give it a description of its own.",
  },
  "alfa-sia-r27": {
    wrong: "A video with sound has neither captions nor a transcript.",
    fix: "Add captions with <track kind=\"captions\">, or turn them on in the video player and correct the automatic ones.",
  },
  "alfa-sia-r29": {
    wrong: "An audio recording is not marked as a version of text that is on the page.",
    fix: "Label the recording as an alternative to the text beside it, or publish a transcript.",
  },
  "alfa-sia-r30": {
    wrong: "An audio recording has no text alternative.",
    fix: "Publish a transcript on the page, or link to it right next to the player.",
  },
  "alfa-sia-r31": {
    wrong: "A video is not marked as a version of text that is on the page.",
    fix: "Label the video as an alternative to the text beside it, or give it captions and a transcript.",
  },
  "alfa-sia-r32": {
    wrong: "A silent video has no audio version of what it shows.",
    fix: "Add an audio track that describes what happens, or publish a written description next to it.",
  },
  "alfa-sia-r33": {
    wrong: "A silent video has no transcript of what it shows.",
    fix: "Publish a written description of what happens in the video next to it.",
  },
  "alfa-sia-r35": {
    wrong: "A silent video has no alternative, so people who cannot see it get nothing.",
    fix: "Publish a written description next to it, or add an audio track that describes it.",
  },
  "alfa-sia-r37": {
    wrong: "A video has no audio description, so people who cannot see it miss what is only shown.",
    fix: "Add an audio-described version, or have the speaker say everything important that is on screen.",
  },
  "alfa-sia-r38": {
    wrong: "A video has no alternative for what it shows.",
    fix: "Add an audio-described version, or publish a transcript that also describes what is on screen.",
  },
  "alfa-sia-r39": {
    wrong: "An image's text alternative is its file name, such as \"IMG_2041.jpg\", which tells a listener nothing.",
    fix: "Replace the alt text with a few words that say what the image tells a sighted reader. If it is only decoration, use alt=\"\".",
  },
  "alfa-sia-r40": {
    wrong: "A region has no name, so a screen reader announces \"region\" and nothing more.",
    fix: "Add aria-labelledby pointing at the region's heading, or an aria-label. If it needs no name, use a plain <div>.",
  },
  "alfa-sia-r48": {
    wrong: "Sound that starts by itself plays for more than three seconds, talking over a screen reader.",
    fix: "Remove autoplay, or make the sound three seconds or shorter.",
  },
  "alfa-sia-r49": {
    wrong: "Sound that starts by itself cannot be paused or stopped.",
    fix: "Remove autoplay, or add a visible pause button near the top of the page.",
  },
  "alfa-sia-r50": {
    wrong: "Sound that starts by itself lasts more than three seconds and cannot be stopped.",
    fix: "Remove autoplay, or add a visible pause button near the top of the page.",
  },
  "alfa-sia-r53": {
    wrong: "A heading skips a level, such as an h4 right after an h2. Screen reader users take that for a missing section.",
    fix: "Change the heading to the next level down from the one before it. Choose the level by the outline, and set the size in CSS.",
  },
  "axe-heading-order": {
    wrong: "A heading skips a level, such as an h4 right after an h2. Screen reader users take that for a missing section.",
    fix: "Change the heading to the next level down from the one before it. Choose the level by the outline, and set the size in CSS.",
  },
  "alfa-sia-r54": {
    wrong: "A part of the page that announces its changes reads out only the piece that changed, which may make no sense alone.",
    fix: "Add aria-atomic=\"true\" to the live region, so that it is read as a whole.",
  },
  "alfa-sia-r55": {
    wrong: "Two landmarks have the same name but hold different things, so a list of landmarks cannot tell them apart.",
    fix: "Give each its own aria-label, such as \"Main menu\" and \"Footer menu\".",
  },
  "alfa-sia-r56": {
    wrong: "Several landmarks of one kind, such as two <nav> elements, have no names that tell them apart.",
    fix: "Give each its own aria-label, such as \"Main menu\", \"Breadcrumb\" and \"Footer menu\". This is usually in the page template.",
  },
  "axe-landmark-unique": {
    wrong: "Several landmarks of one kind, such as two <nav> elements, have no names that tell them apart.",
    fix: "Give each its own aria-label, such as \"Main menu\", \"Breadcrumb\" and \"Footer menu\". This is usually in the page template.",
  },
  "alfa-sia-r57": {
    wrong: "Some text is outside every landmark, so people who move by landmark never reach it.",
    fix: "Move the text inside <header>, <nav>, <main>, <aside> or <footer>. This is usually in the page template: a banner, a cookie notice or a pop-up.",
  },
  "axe-region": {
    wrong: "Some of the page is outside every landmark, so people who move by landmark never reach it.",
    fix: "Move it inside <header>, <nav>, <main>, <aside> or <footer>. This is usually in the page template: a banner, a cookie notice or a pop-up.",
  },
  "alfa-sia-r59": {
    wrong: "The page has no headings, so screen reader users cannot see its outline or jump between its parts.",
    fix: "Add an <h1> that names the page, and an <h2> for each section.",
  },
  "alfa-sia-r60": {
    wrong: "A group of form fields, such as a set of radio buttons, has no name, so the question they answer is not announced.",
    fix: "Put the fields in a <fieldset> with a <legend> that asks the question, or add aria-labelledby to the group.",
  },
  "alfa-sia-r61": {
    wrong: "The page's first heading is not a level 1 heading.",
    fix: "Make the page's own title an <h1>, and let it come before any other heading. Headings in a menu or banner above it can be plain text.",
  },
  "axe-page-has-heading-one": {
    wrong: "The page has no level 1 heading, which is what screen reader users look for to know where they are.",
    fix: "Make the page's title an <h1>.",
  },
  "alfa-sia-r62": {
    wrong: "A link inside a paragraph differs from the words around it only by its color, so some readers cannot see that it is a link.",
    fix: "Underline links in running text: a { text-decoration: underline; }.",
  },
  "axe-link-in-text-block": {
    wrong: "A link inside a paragraph differs from the words around it only by its color, so some readers cannot see that it is a link.",
    fix: "Underline links in running text: a { text-decoration: underline; }.",
  },
  "alfa-sia-r67": {
    wrong: "An image marked as decoration is still announced by screen readers, because something else gives it a name.",
    fix: "If it is decoration, keep alt=\"\" and remove its title, aria-label and aria-labelledby. If it means something, describe it in alt.",
  },
  "alfa-sia-r70": {
    wrong: "The page uses an HTML element that is no longer part of the standard, such as <center>, <font> or <marquee>.",
    fix: "Replace it with a current element, and set its look in CSS. The element is named in the markup shown for this issue.",
  },
  "alfa-sia-r71": {
    wrong: "A paragraph is justified on both sides. The uneven gaps make it hard to follow for people with dyslexia. This is level AAA advice.",
    fix: "In the CSS, replace text-align: justify with text-align: left.",
  },
  "alfa-sia-r72": {
    wrong: "A paragraph is set in capitals by its style. Words in capitals lose their shape, and are slower to read. This is advice, not a WCAG requirement.",
    fix: "Remove text-transform: uppercase from the style that applies to the paragraph, and use bold or size for emphasis.",
  },
  "alfa-sia-r73": {
    wrong: "A paragraph's lines are closer together than one and a half times the text size, which makes it hard to keep the place. This is level AAA advice.",
    fix: "In the CSS, set line-height: 1.5 (with no unit) on body text. If only some paragraphs are listed, look for a class on them that sets a smaller line-height.",
  },
  "alfa-sia-r74": {
    wrong: "Text size is set in a fixed unit such as px, so it does not follow the text size a reader has chosen in the browser. This is level AAA advice.",
    fix: "In the CSS, change font-size from px to rem: divide by 16, so 14px becomes 0.875rem and 18px becomes 1.125rem.",
  },
  "alfa-sia-r75": {
    wrong: "Text is smaller than 9 pixels, too small for many people to read.",
    fix: "Raise its font-size. Body text is best at 1rem (16 pixels) or more.",
  },
  "alfa-sia-r76": {
    wrong: "A table's header cell is not exposed as a header, so its column or row is read without its heading.",
    fix: "Use <th scope=\"col\"> or <th scope=\"row\">, and remove any role attribute that overrides it.",
  },
  "alfa-sia-r77": {
    wrong: "A cell in a data table has no header cell, so a screen reader reads the value without saying what it is.",
    fix: "Check that the row or column of the cell has a <th>, with scope=\"col\" at the top of a column and scope=\"row\" at the start of a row. Common causes: the first cell of a row is a <td>, a cell spans several rows or columns, or a headers attribute names the wrong ids. If the table is only for layout, add role=\"presentation\".",
  },
  "axe-td-has-header": {
    wrong: "A cell in a data table has no header cell, so a screen reader reads the value without saying what it is.",
    fix: "Mark the table's headings as <th>, with scope=\"col\" at the top of a column and scope=\"row\" at the start of a row.",
  },
  "alfa-sia-r78": {
    wrong: "A heading has nothing under it before the next heading of the same or a higher level. Often it is text made a heading for its look.",
    fix: "If a section belongs there, add its content. If it is only large text, make it a <p> and set its size in CSS.",
  },
  "alfa-sia-r79": {
    wrong: "Preformatted text that is not code, such as a drawing made of characters, is read out symbol by symbol.",
    fix: "Put it in a <figure> with a <figcaption> that says what it shows, or use a real table or image instead. For code, put it in <pre><code>.",
  },
  "alfa-sia-r80": {
    wrong: "A paragraph's line height is set in a fixed unit such as px, so lines overlap when a reader makes text larger. This is level AAA advice.",
    fix: "In the CSS, give line-height a number with no unit: line-height: 1.5.",
  },
  "alfa-sia-r85": {
    wrong: "A whole paragraph is in italics, which many people with dyslexia find hard to read. This is advice, not a WCAG requirement.",
    fix: "Remove font-style: italic from the paragraph. Keep italics for a few words, and set a note or quotation apart with a border or indent.",
  },
  "alfa-sia-r87": {
    wrong: "The first thing the Tab key reaches is not a working link to the main content, so keyboard users go through the whole menu on every page.",
    fix: "Add <a href=\"#main\">Skip to main content</a> as the first thing in the body, and id=\"main\" on the <main> element. The link may be hidden until it has focus.",
  },
  "axe-skip-link": {
    wrong: "The skip link points at something that is not on the page, so it does nothing.",
    fix: "Make the link's href match the id of the main content, such as href=\"#main\" and <main id=\"main\" tabindex=\"-1\">.",
  },
  "axe-accesskeys": {
    wrong: "Two controls on the page use the same accesskey, so the shortcut does not work as expected.",
    fix: "Give each a different key, or better, remove accesskey: it often clashes with browser and screen reader shortcuts.",
  },
  "axe-aria-allowed-role": {
    wrong: "An element has a role that HTML does not allow on it, so it may be announced wrongly.",
    fix: "Remove the role, or use an element made for the job: a <button> for an action, an <a> for a link.",
  },
  "axe-aria-braille-equivalent": {
    wrong: "An element has a braille-only label or role description, with no ordinary one for people who listen.",
    fix: "Add aria-label beside aria-braillelabel, and aria-roledescription beside aria-brailleroledescription, or remove the braille ones.",
  },
  "axe-aria-dialog-name": {
    wrong: "A dialog has no name, so a screen reader does not say what has opened.",
    fix: "Add aria-labelledby to the dialog, pointing at its heading, or an aria-label.",
  },
  "axe-aria-hidden-body": {
    wrong: "The whole page is hidden from screen readers by aria-hidden on the <body>.",
    fix: "Remove aria-hidden from <body>. If a script sets it while a dialog is open, hide the content behind the dialog instead.",
  },
  "axe-aria-meter-name": {
    wrong: "A meter has no name, so its value is read without saying what it measures.",
    fix: "Add an aria-label, such as \"Storage used\".",
  },
  "axe-aria-progressbar-name": {
    wrong: "A progress bar has no name, so its value is read without saying what is in progress.",
    fix: "Add an aria-label, such as \"Upload progress\".",
  },
  "axe-aria-roledescription": {
    wrong: "An element with no role of its own has aria-roledescription, which has nothing to describe.",
    fix: "Remove aria-roledescription, or give the element a real role.",
  },
  "axe-aria-tab-name": {
    wrong: "A tab has no name, so a screen reader cannot say what it opens.",
    fix: "Put text in the tab, or add an aria-label.",
  },
  "axe-aria-text": {
    wrong: "Something marked as plain text with role=\"text\" holds a link or a control, which then is not announced.",
    fix: "Remove role=\"text\", or move the control outside it.",
  },
  "axe-aria-tooltip-name": {
    wrong: "A tooltip has no text a screen reader can announce.",
    fix: "Put the text inside the tooltip element, or add an aria-label.",
  },
  "axe-aria-treeitem-name": {
    wrong: "An item in a tree has no name.",
    fix: "Put text in the item, or add an aria-label.",
  },
  "axe-blink": {
    wrong: "Text blinks, which distracts readers and cannot be stopped.",
    fix: "Remove the <blink> element, and use bold or color with enough contrast instead.",
  },
  "axe-marquee": {
    wrong: "Text scrolls by itself, and cannot be stopped.",
    fix: "Remove the <marquee> element, and show the text standing still.",
  },
  "axe-definition-list": {
    wrong: "A <dl> holds something other than terms and their descriptions, so its structure is not announced.",
    fix: "Keep only <dt> and <dd> directly inside <dl>, each <dt> followed by its <dd>. A <div> around each pair is allowed.",
  },
  "axe-dlitem": {
    wrong: "A <dt> or <dd> is not inside a <dl>, so it is not announced as a term or its description.",
    fix: "Put it inside a <dl>, or use a <p>.",
  },
  "axe-list": {
    wrong: "A <ul> or <ol> holds something other than list items, so screen readers may miscount the list.",
    fix: "Put everything in the list inside an <li>. Move headings and wrappers outside the <ul> or <ol>.",
  },
  "axe-listitem": {
    wrong: "An <li> is not inside a <ul> or <ol>, so it is not announced as part of a list.",
    fix: "Wrap the items in a <ul> or <ol>, and remove any role on it that overrides \"list\".",
  },
  "axe-empty-table-header": {
    wrong: "A table's header cell has no text, so the cells it heads have no heading.",
    fix: "Put a short heading in it. If the corner cell is meant to be blank, make it a <td>.",
  },
  "axe-focus-order-semantics": {
    wrong: "Something the Tab key stops at has no role that says what it is.",
    fix: "Use a <button> or a link if it does something. If not, remove tabindex.",
  },
  "axe-form-field-multiple-labels": {
    wrong: "A form field has more than one <label>, and screen readers may read only one of them.",
    fix: "Keep one <label>. Put further help in an element that the field names with aria-describedby.",
  },
  "axe-label-title-only": {
    wrong: "A form field's only label is a title or a description, which is not shown on the page.",
    fix: "Add a visible <label> whose for attribute matches the field's id.",
  },
  "axe-frame-tested": {
    wrong: "The content of an iframe could not be tested, so nothing is known about it.",
    fix: "Nothing to fix in the page itself. Test the framed page on its own, and ask its owner for its accessibility record if it is another organization's.",
  },
  "axe-hidden-content": {
    wrong: "Part of the page is hidden, and hidden content is not tested.",
    fix: "Nothing to fix yet. Open the menus, tabs and dialogs on the page, and check what they show with \"Check a page\" or by hand.",
  },
  "axe-image-redundant-alt": {
    wrong: "An image's text alternative repeats the words right beside it, so a screen reader says them twice.",
    fix: "Give the image an empty alternative, alt=\"\", because the text beside it already says it.",
  },
  "axe-landmark-banner-is-top-level": {
    wrong: "The page's banner is inside another landmark, so it is not found where it is expected.",
    fix: "Move the site's <header> out of <main>, <nav>, <aside> and any element with a landmark role.",
  },
  "axe-landmark-complementary-is-top-level": {
    wrong: "An <aside> is inside another landmark, so it is harder to find.",
    fix: "Move the <aside> out, beside <main>. If it belongs to the text around it, use a <div>.",
  },
  "axe-landmark-contentinfo-is-top-level": {
    wrong: "The page's footer is inside another landmark, so it is not found where it is expected.",
    fix: "Move the site's <footer> out of <main>, <nav>, <aside> and any element with a landmark role.",
  },
  "axe-landmark-main-is-top-level": {
    wrong: "The main content is inside another landmark, so it is not found where it is expected.",
    fix: "Move <main> out, so that it stands beside <header> and <footer>.",
  },
  "axe-landmark-no-duplicate-banner": {
    wrong: "The page has more than one banner.",
    fix: "Keep one <header> for the site. Remove role=\"banner\" from the others.",
  },
  "axe-landmark-no-duplicate-contentinfo": {
    wrong: "The page has more than one page footer.",
    fix: "Keep one <footer> for the site. Remove role=\"contentinfo\" from the others.",
  },
  "axe-landmark-no-duplicate-main": {
    wrong: "The page has more than one <main>, so it is not clear where the content starts.",
    fix: "Keep one <main>, and turn the others into <div> or <section>.",
  },
  "axe-landmark-one-main": {
    wrong: "The page has no <main>, so screen reader users cannot jump to the content.",
    fix: "Put the page's content in one <main> element. This is usually in the page template.",
  },
  "axe-meta-viewport-large": {
    wrong: "The page limits how far people can zoom in.",
    fix: "Remove maximum-scale and user-scalable=no from the viewport meta tag.",
  },
  "axe-p-as-heading": {
    wrong: "A paragraph is made to look like a heading, so it is missing from the page's outline.",
    fix: "Make it a real heading, <h2> or <h3>, at the level its place in the page calls for.",
  },
  "axe-scope-attr-valid": {
    wrong: "A scope attribute is on the wrong element, or has a value that does not exist.",
    fix: "Use scope only on <th>, with \"col\", \"row\", \"colgroup\" or \"rowgroup\".",
  },
  "axe-server-side-image-map": {
    wrong: "A picture's clickable areas are worked out by the server from the mouse position, so they cannot be used from a keyboard.",
    fix: "Remove ismap, and use ordinary links or a <map> with an <area> and alt text for each link.",
  },
  "axe-summary-name": {
    wrong: "A <summary> element has no text, so the control that opens the details has no name.",
    fix: "Put text in the summary that says what it opens.",
  },
  "axe-tabindex": {
    wrong: "A tabindex above zero pulls a control out of its place, so the Tab key jumps around the page.",
    fix: "Change it to tabindex=\"0\", or remove it, and put the elements in the right order in the HTML.",
  },
  "axe-table-duplicate-name": {
    wrong: "A table's summary repeats its caption, so it is read twice.",
    fix: "Keep the <caption>, and remove the summary attribute.",
  },
  "axe-table-fake-caption": {
    wrong: "A table's title is typed into a cell that spans the table, so it is read as data.",
    fix: "Remove that row, and put the title in a <caption> as the first thing inside <table>.",
  },
  "color-contrast-enhanced": {
    wrong: "Text meets the AA contrast, but not the stronger level AAA one.",
    fix: "For AAA, darken the text or change the background until the ratio is at least 7 to 1, or 4.5 to 1 for large text.",
  },
  "identical-links-same-purpose": {
    wrong: "Links with the same text go to different places. This is level AAA advice.",
    fix: "Make each link's own text say where it goes.",
  },
  "meta-refresh-no-exceptions": {
    wrong: "The page refreshes or redirects itself, however long it waits. This is level AAA advice.",
    fix: "Remove the meta refresh. Redirect on the server, or let the reader choose when to reload.",
  },
  "presentation-role-conflict": {
    wrong: "Something marked as decoration still takes focus or has a name, so it is announced after all.",
    fix: "If it is decoration, remove its tabindex, aria-label and title. If it matters, remove role=\"presentation\", role=\"none\" or the empty alt.",
  },
};

const ACT: Record<string, string> = {};

/** For a check without a written entry: say what it is, and where the rule is documented. */
// Names, in this project's words, for the checks that only Alfa has. Each
// says what the rule tests, read from the rule's open-source code.
const ALFA_TITLES: Record<string, string> = {
  "sia-r21": "Role attribute names a real role",
  "sia-r22": "Video has captions",
  "sia-r23": "Audio has a transcript",
  "sia-r24": "Video has a transcript",
  "sia-r25": "What a video shows is also said in its audio",
  "sia-r26": "Silent video stands in for text that is on the page",
  "sia-r27": "Video's audio has captions or a transcript",
  "sia-r29": "Audio stands in for text that is on the page",
  "sia-r30": "Audio has a text alternative",
  "sia-r31": "Video stands in for text that is on the page",
  "sia-r32": "Silent video has an audio alternative",
  "sia-r33": "Silent video has a transcript",
  "sia-r35": "Silent video has an alternative",
  "sia-r37": "Video has audio description",
  "sia-r38": "Video has an alternative for what it shows",
  "sia-r39": "Image's name is not just its file name",
  "sia-r40": "Region has an accessible name",
  "sia-r48": "Audio that plays by itself is short",
  "sia-r49": "Audio that plays by itself can be paused or stopped",
  "sia-r50": "Audio that plays by itself is short or can be stopped",
  "sia-r53": "Headings do not skip levels",
  "sia-r54": "Live region is announced as a whole",
  "sia-r55": "Landmarks with the same name hold the same content",
  "sia-r56": "Landmarks of one kind have different names",
  "sia-r57": "Text is inside a landmark",
  "sia-r59": "Page has a heading",
  "sia-r60": "Group of form fields has an accessible name",
  "sia-r61": "Page starts with a level 1 heading",
  "sia-r62": "Link in a block of text stands out by more than color",
  "sia-r67": "Decorative image is hidden from assistive technology",
  "sia-r70": "Page uses no obsolete elements",
  "sia-r71": "Paragraph text is not justified",
  "sia-r72": "Paragraph text is not all capitals",
  "sia-r73": "Paragraph line height is at least 1.5",
  "sia-r74": "Font size uses a relative unit",
  "sia-r75": "Font size is not tiny",
  "sia-r76": "Table header cell has a header role",
  "sia-r77": "Table data cell belongs to a header cell",
  "sia-r78": "Heading is followed by content",
  "sia-r79": "Preformatted text is not hidden from assistive technology alone",
  "sia-r80": "Line height uses a relative unit",
  "sia-r85": "Paragraph text is not all italic",
  "sia-r87": "First focusable element is a link to the main content",
  "sia-r111": "Target is at least 44 by 44 pixels",
  "sia-r113": "Target is at least 24 by 24 pixels, or has space around it",
};

export function checkHelp(checkId: string, title: string, act: string[] = ACT[checkId] ? [ACT[checkId]!] : []): Help {
  const entry = HELP[checkId];
  // Engine-specific checks are named after the engine's rule; their public
  // documentation is the engine's own.
  const alfa = /^alfa-(sia-r\d+)$/.exec(checkId)?.[1];
  const axe = /^axe-(.+)$/.exec(checkId)?.[1];
  if (checkId.startsWith("ibm-"))
    return {
      title,
      wrong: `A third engine, IBM's Equal Access Checker, reports this: “${title}”. The two engines behind the score do not, so it is not counted.`,
      fix: "Look at the element. If the engine is right, repair it and judge it a failure here; if the page is fine, judge it a pass.",
      url: "https://www.ibm.com/able/requirements/checker-rule-sets",
    };
  const shown = alfa ? (ALFA_TITLES[alfa] ?? `Alfa rule ${alfa.toUpperCase()}`) : title;
  const url = act[0] ? `https://www.w3.org/WAI/standards-guidelines/act/rules/${act[0]}/` : alfa ? `https://alfa.siteimprove.com/rules/${alfa}` : axe ? `https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md` : "";
  return {
    title: shown,
    wrong: entry?.wrong ?? (alfa ? `The page fails Alfa's check “${shown}” (${alfa.toUpperCase()}). The rule's documentation says exactly what it tests.` : `The page fails this check: ${title}.`),
    fix: entry?.fix ?? "See the rule's documentation and the W3C explanation of the success criterion it belongs to.",
    url,
  };
}

/** Remember each check's ACT rule, so help links can point at the W3C's own page for it. */
export function registerAct(checks: Record<string, { act: string[] }>): void {
  for (const [id, check] of Object.entries(checks)) if (check.act[0]) ACT[id] = check.act[0];
}

/**
 * What is wrong, in a few plain words, for a check that failed. A rule is
 * named for what should be so ("Page has a title"), which over a list of
 * failures reads as if nothing were wrong. Results nobody has settled keep
 * the rule's name: nothing has been found wrong there yet.
 */
const FAULTS: Record<string, string> = {
  "alfa-sia-r27": "Video or audio has no captions",
  "alfa-sia-r30": "Audio has no transcript",
  "alfa-sia-r35": "Silent video has no text or audio description",
  "alfa-sia-r37": "Video has no audio description",
  "alfa-sia-r38": "Video has no audio description or transcript",
  "alfa-sia-r39": "Image described only by its file name",
  "alfa-sia-r50": "Sound plays by itself with no way to stop it",
  "alfa-sia-r62": "Link can only be told from the text around it by its color",
  "alfa-sia-r67": "Image marked as decoration is still announced",
  "alfa-sia-r76": "Table heading is not marked as a heading",
  "alfa-sia-r77": "Table cell has no heading",
  "aria-allowed-attr": "Element has an ARIA attribute it may not have",
  "aria-hidden-focus": "Keyboard can reach something hidden from screen readers",
  "aria-required-attr": "Control does not say its state, such as checked or not",
  "aria-required-children": "Element is missing the parts its role needs",
  "aria-required-parent": "Element is outside the group its role needs",
  "aria-valid-attr": "ARIA attribute does not exist, so it does nothing",
  "aria-valid-attr-value": "ARIA attribute has a value that means nothing",
  "audio-alternative": "Audio has no transcript",
  "autocomplete-valid": "Form field has a wrong autofill setting",
  "axe-aria-braille-equivalent": "Braille label has no ordinary label beside it",
  "axe-aria-hidden-body": "The whole page is hidden from screen readers",
  "axe-aria-meter-name": "Meter has no name",
  "axe-aria-progressbar-name": "Progress bar has no name",
  "axe-aria-roledescription": "Role description is on an element with no role",
  "axe-aria-tab-name": "Tab has no name",
  "axe-aria-tooltip-name": "Tooltip has no text",
  "axe-blink": "Text blinks",
  "axe-definition-list": "List of terms is put together wrongly",
  "axe-dlitem": "Term or definition is outside its list",
  "axe-form-field-multiple-labels": "Form field has more than one label",
  "axe-link-in-text-block": "Link can only be told from the text around it by its color",
  "axe-list": "List has something in it that is not a list item",
  "axe-listitem": "List item is outside a list",
  "axe-marquee": "Text scrolls by itself",
  "axe-p-as-heading": "Paragraph is styled to look like a heading",
  "axe-server-side-image-map": "Image map cannot be used with a keyboard",
  "axe-summary-name": "Opening and closing section has no name",
  "axe-table-fake-caption": "Table caption is typed into a cell",
  "axe-td-has-header": "Table cell has no heading",
  "button-name": "Button or menu item has no name",
  "bypass": "No way to skip past the repeated parts of the page",
  "color-contrast": "Text is too faint against its background",
  "duplicate-id": "Two elements share one id",
  "empty-heading": "Heading is empty",
  "focus-visible": "Nothing shows where the keyboard is",
  "form-label": "Form field has no label",
  "frame-focusable-content": "Keyboard cannot reach what is inside a frame",
  "frame-title": "Frame has no name",
  "frame-title-unique": "Different frames have the same name",
  "html-has-lang": "Page does not say what language it is in",
  "html-lang-valid": "Page names a language that does not exist",
  "html-xml-lang-mismatch": "Page names two different languages",
  "identical-links-same-context": "Links with the same words go to different places",
  "image-alt": "Image has no description",
  "inline-spacing": "Reader cannot change the spacing of the text",
  "input-image-alt": "Image button has no description",
  "label-in-name": "What a control shows is not in the name it is announced by",
  "link-name": "Link has no text to announce",
  "meta-refresh": "Page reloads or moves on by itself",
  "meta-viewport": "Page stops the reader from zooming in",
  "nested-interactive": "Control is inside another control",
  "no-autoplay-audio": "Sound plays by itself",
  "object-alt": "Embedded object has no description",
  "orientation-lock": "Page works only one way up",
  "page-title": "Page has no title",
  "role-valid": "Element has a role that does not exist",
  "scrollable-region-focusable": "Keyboard cannot scroll part of the page",
  "summary-name": "Opening and closing section has no name",
  "svg-img-alt": "Drawing has no description",
  "td-headers-attr": "Table cell points to a heading that is not in its table",
  "th-has-data-cells": "Table heading has no cells under it",
  "valid-lang": "Text names a language that does not exist",
  "video-caption": "Video has no captions",
  "image-alt-file-name": "Image described only by its file name",
  "colour-pair": "Only one of text color and background color is set",
};

export const faultOf = (checkId: string, title: string): string => FAULTS[checkId] ?? checkHelp(checkId, title).title;
/** The help for a failure, under the name that says what is wrong. */
export const faultHelp = (checkId: string, title: string): Help => ({ ...checkHelp(checkId, title), title: faultOf(checkId, title) });
