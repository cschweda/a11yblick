<script setup lang="ts">
// The images to fix on one site, for the people who write its pages. They
// have no account here and need no knowledge of accessibility: why it
// matters, how to fix it, then each image. Every sentence stands alone.
import type { ReportImage } from "@a11yblick/db";

const props = defineProps<{ site: string; pages: number; images: ReportImage[]; pictures: string }>();
const { notFiles } = useRuntimeConfig().public;
const missing = (i: ReportImage) => (i.words !== null && i.missing !== null ? `The scanner read ${plural(i.words, "different word")} in this image. ${i.missing === i.words ? "None of them is" : `${fmtInt(i.missing)} of them are not`} anywhere in the text of the page.` : "");
const link = (i: ReportImage) => i.pages.some((p) => p.pdf);
const certain = computed(() => props.images.filter((i) => i.kind === "file-name").length);
</script>

<template>
  <div>
    <section class="section" aria-labelledby="why-h">
      <h2 id="why-h">Why a picture of text shuts people out</h2>
      <div class="rep-cards">
        <div class="panel"><h3>It cannot be heard</h3><p>People who are blind use a screen reader, a program that reads the text of a page aloud. It does not read the words inside a picture. It reads only the short description the page gives with the picture. If that is “Flyer.jpg”, the listener hears “Flyer.jpg” and none of the details.</p></div>
        <div class="panel"><h3>It cannot be enlarged cleanly</h3><p>Text on a page stays sharp when it is enlarged, and its lines break again to fit the screen. The words in a picture blur, or run off the side. On a phone they shrink with the picture.</p></div>
        <div class="panel"><h3>It cannot be adapted</h3><p>Some people change the colors, the spacing or the typeface of a page in order to read it. None of that changes the words in a picture.</p></div>
        <div class="panel"><h3>It is not text</h3><p>A date, a telephone number or a web address in a picture is not a link that can be followed, and not text that the browser can find or copy as it does the text of a page.</p></div>
      </div>
      <p>Two requirements of the Web Content Accessibility Guidelines (WCAG) 2.1 are about this: <a href="https://www.w3.org/WAI/WCAG21/Understanding/non-text-content.html" rel="noopener noreferrer">1.1.1 Non-text Content</a> (Level A) asks for a text alternative that serves the same purpose as the image, and <a href="https://www.w3.org/WAI/WCAG21/Understanding/images-of-text.html" rel="noopener noreferrer">1.4.5 Images of Text</a> (Level AA) asks for text in place of pictures of text, with exceptions such as a logo.</p>
    </section>

    <section class="section" aria-labelledby="how-h">
      <h2 id="how-h">How to fix it</h2>
      <p><strong>A quick test:</strong> cover the image with your hand. If the page no longer says what, when, where, how to sign up and whom to ask, those details have to be typed on the page.</p>
      <ol class="rep-steps">
        <li><h3>Type the details on the page</h3><p>Put them in the page itself, beside the image: headings, short paragraphs, a list, and real links for web and email addresses. The image can stay. Its description (“alt text”) then only has to say what it is.</p></li>
        <li><h3>Or remove the image</h3><p>If the event is over, or the page already says everything the image says, delete the image. That is a complete fix.</p></li>
        <li><h3>Or link to an accessible document</h3><p>A PDF or Word version helps only if the document is itself accessible. A scan, or a flyer saved as a PDF, usually is not. A file can be checked at <a :href="notFiles.url" rel="noopener noreferrer">{{ notFiles.name }}</a>.</p></li>
      </ol>
      <h3>An example</h3>
      <div class="rep-pair">
        <div class="panel" data-kind="bad"><p class="label">Before</p><p>One picture of a flyer. Its description is “Flyer_final2.jpg”.</p><p class="small muted">A listener hears: “Flyer final 2 dot J P G, image.”</p></div>
        <div class="panel" data-kind="good"><p class="label">After</p><p><strong>Community Safety Forum</strong><br>Tuesday, May 4, 6 to 8 p.m.<br>Harbor Library, 200 Main Street<br>Free. Register by April 28 on the library’s website.</p><p class="small muted">The flyer stays beside it, described as “Flyer for the Community Safety Forum. The details are on this page.”</p></div>
      </div>
      <h3>What does not fix it</h3>
      <ul class="plainlist">
        <li><strong>The whole flyer pasted into the description.</strong> It is heard as one long run, with no headings and no links, and people who can see but need larger text do not get it.</li>
        <li><strong>A file name as the description.</strong></li>
        <li><strong>A larger or sharper picture.</strong> It is still a picture.</li>
        <li><strong>The same picture inside a PDF.</strong></li>
      </ul>
    </section>

    <section class="section" aria-labelledby="list-h">
      <h2 id="list-h">{{ images.length === 1 ? "The image" : `The ${fmtInt(images.length)} images` }} to fix</h2>
      <p v-if="images.length === 0">No such image is recorded on this site now. Either all were fixed, or a person looked at them and found that nothing was missing.</p>
      <article v-for="(i, nth) in images" :key="nth" class="panel rep-item" :aria-labelledby="`image-${nth + 1}`">
        <h3 :id="`image-${nth + 1}`">Image {{ fmtInt(nth + 1) }}<span class="sr-only">, on {{ i.pages[0]!.url }}</span></h3>
        <div class="rep-two">
          <div>
            <template v-if="i.picture">
              <ShotView :page-id="i.picture.pageId" :width="i.picture.width" :height="i.picture.height" :version="i.picture.at" :focus="i.picture" :from="`${pictures}/${i.picture.pageId}`" outline entire :alt="`Image ${nth + 1}, outlined in blue, in a picture of the page it is on.`" />
              <p class="small muted">The page as it was on <AppTime :at="i.picture.at" format="date" />, with the image outlined in blue. Other outlines, if there are any, mark other results of the scan.</p>
            </template>
            <p v-else class="small muted">There is no picture of this image here. Open the page to see it.</p>
          </div>
          <div>
            <h4>Where it is</h4>
            <ol v-if="i.pages.length > 1" class="rep-urls"><li v-for="p in i.pages" :key="p.id"><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a></li></ol>
            <p v-else class="rep-urls"><a :href="i.pages[0]!.url" rel="noopener noreferrer">{{ i.pages[0]!.url }}</a></p>
            <p v-if="i.src" class="small"><a :href="i.src" rel="noopener noreferrer">Open the image by itself<span class="sr-only">: image {{ nth + 1 }}</span></a></p>
            <h4>What is wrong</h4>
            <p v-if="i.kind === 'file-name'">The only description of this image is a file name<template v-if="i.description.is === 'text'">: “{{ i.description.text }}”</template>. That is all a person using a screen reader is told about it. This fails WCAG 1.1.1.</p>
            <template v-else>
              <p>{{ missing(i) || "The scanner found a lot of text in this image that is not on the page." }}</p>
              <p v-if="i.description.is === 'text'">What a screen reader is given in place of the image: “{{ i.description.text }}”</p>
              <p v-else-if="i.description.is === 'empty'">The page tells screen readers to skip this image, so a person using one is not told that it is there.</p>
              <p v-else-if="i.description.is === 'none'">The image has no description at all.</p>
            </template>
            <h4>What to do</h4>
            <ul class="plainlist">
              <li>Type what the image says on the page, as text<template v-if="i.pages.length > 1">, on each of the {{ fmtInt(i.pages.length) }} pages above</template>. Or delete the image if it is no longer needed.</li>
              <li v-if="i.kind === 'file-name'">If the image stays, replace the file name in its description with a few words that say what it is.</li>
              <li v-else-if="i.description.is === 'empty' || i.description.is === 'none'">If the image stays, give it a short description that says what it is.</li>
              <li v-if="link(i)">{{ i.pages.length > 1 ? "At least one of these pages" : "This page" }} links to a PDF. If the PDF says the same and is accessible, that may be enough.</li>
              <li v-if="i.kind === 'text'">If the page already gives everything that matters in other words, nothing needs to change. Tell the person who sent this link, who can then take the image off the list.</li>
            </ul>
          </div>
        </div>
      </article>
    </section>

    <section class="section" aria-labelledby="about-h">
      <h2 id="about-h">How the images were found</h2>
      <p>A program opened each page of {{ site }} and read the text in its large images, only to compare it with the text of the page. It does not keep the words, only how many there were. <template v-if="certain < images.length">It can misread, so an image listed for the text in it is a question for a person, not a failure.</template><template v-if="certain"> {{ certain === images.length ? "Each image here is" : `${fmtInt(certain)} of the images ${certain === 1 ? "is" : "are"}` }} listed because the only description is a file name, which is a failure.</template></p>
      <p>Images that the program could not read are not in this list, and it can miss one. An image that is not listed has not been shown to be accessible.</p>
    </section>
  </div>
</template>
