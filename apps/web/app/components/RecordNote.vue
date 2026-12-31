<script setup lang="ts">
// Whether what the scores are made of is still what the scans recorded (design §9.1): the last daily comparison.
import type { PublicRecord } from "@a11yblick/db";
defineProps<{ record: PublicRecord | null }>();
</script>

<template>
  <p v-if="!record">The stored results have not yet been compared with the log on this installation. The first comparison is made shortly after the app starts.</p>
  <p v-else-if="record.ok && record.late" class="standing" data-kind="provisional"><strong>The daily comparison of the stored results with the log is overdue.</strong> The last one, <AppTime :at="record.at" />, found no difference. Whether anything was changed since is not known.</p>
  <p v-else-if="record.ok"><strong>{{ fmtInt(record.same) }} of {{ fmtInt(record.pages) }} stored page results have the outcome of every test, and the counts, that their scan recorded.</strong> <template v-if="record.before">The other {{ fmtInt(record.before) }} {{ record.before === 1 ? "is" : "are" }} from before the log was kept, and cannot be compared. </template>None differs. What only keeps a score below 100, such as third-party content or a test that did not finish, is not part of this comparison. Compared <AppTime :at="record.at" />.</p>
  <p v-else class="standing" data-kind="provisional"><strong>The stored results and the log do not agree.</strong> <template v-if="record.differing">{{ fmtInt(record.differing) }} of {{ fmtInt(record.pages) }} page results differ from what their scan recorded. </template><template v-else>The log itself does not verify. </template>The scores should not be relied on until this has been explained. Compared <AppTime :at="record.at" />.</p>
</template>
