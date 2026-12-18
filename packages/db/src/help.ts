// What is wrong and how to fix it, in plain words, for the checks that turn
// up most. Written for this project; nothing here is taken from a commercial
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
    fix: "Add tabindex=\"0\" to the scrolling element, and give it a name with aria-label.",
  },
  "frame-focusable-content": {
    wrong: "An iframe with interactive content has been taken out of the tab order, so keyboard users cannot reach what is in it.",
    fix: "Remove the negative tabindex from the iframe.",
  },
  "label-in-name": {
    wrong: "A control's visible label is not part of its accessible name. Someone using voice control says the words they see, and nothing happens.",
    fix: "Make the accessible name start with, or at least contain, the visible text.",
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
