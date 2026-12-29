<script setup lang="ts">
// What third-party content is and who can fix it: the same words wherever
// it is listed, for a reader who may quote them (design §10.6).
defineProps<{ many?: boolean }>();
</script>

<template>
  <div>
    <p><strong>These are not failures in {{ many ? "a site’s" : "this site’s" }} own content or code, and nobody can fix them there.</strong> Third-party content is a map, a chart, a video or a form that a page shows in a frame and that is loaded from another address. Its code comes from that address. Only whoever made or supplies the content can fix it.</p>
    <p>The organization that runs the site may have made a map or a chart itself, with a supplier’s tool. It can then change what the tool lets its author change, such as a title or a color. The code that the tool produces is its supplier’s to correct.</p>
    <p>These failures still count in the site’s score, because visitors meet the content on the page. They are counted and listed apart from the failures that the site can fix.</p>
  </div>
</template>
