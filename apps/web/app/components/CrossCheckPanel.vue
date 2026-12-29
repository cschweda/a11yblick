<script setup lang="ts">
// A third engine's opinion of a site, beside the score and never in it.
import type { CrossFigures } from "@a11yblick/db";
const props = defineProps<{ cross: CrossFigures; siteId: number }>();
const shared = computed(() => props.cross.same + props.cross.onlyIt + props.cross.onlyScore);
const share = computed(() => (shared.value ? Math.floor((props.cross.same / shared.value) * 1000) / 10 : null));
</script>

<template>
  <section class="section panel" aria-labelledby="cross-h">
    <h2 id="cross-h">Checked again by a third engine</h2>
    <p style="max-width: 70ch">The score comes from Alfa and axe-core. As a cross-check, each page is then tested by a third engine: IBM’s Equal Access Checker, version {{ cross.version }}. <strong>It cannot make a check pass or fail.</strong> What it alone reports about Level A or AA is referred to a person, and until that person has decided, the check concerned is counted as not yet passed, which lowers the score, and not as failed.</p>
    <dl class="facts">
      <div>
        <dt>Same answer as Alfa and axe-core</dt>
        <dd class="figure">{{ share === null ? "—" : `${share}%` }}</dd>
        <dd class="small muted">{{ fmtInt(cross.same) }} of the {{ plural(shared, "check") }} that both they and IBM settled. A check is one success criterion on one page.</dd>
      </div>
      <div>
        <dt>IBM alone</dt>
        <dd class="figure">{{ fmtScore(cross.score) }}</dd>
        <dd class="small muted">{{ fmtInt(cross.passed) }} of the {{ plural(cross.checks, "check") }} it settled passed, on {{ fmtInt(cross.pages) }} of {{ plural(cross.of, "page") }}.</dd>
      </div>
      <div>
        <dt>Only IBM reports</dt>
        <dd class="figure" :class="countTone(cross.toReview, 'warn')"><NuxtLink v-if="cross.toReview" :to="`${sitePath(siteId)}/review?why=ibm-only`" class="plain">{{ fmtInt(cross.toReview) }}<span class="sr-only"> elements only IBM reports</span></NuxtLink><template v-else>0</template></dd>
        <dd class="small muted">{{ cross.toReview ? `${cross.toReview === 1 ? "Element" : "Elements"}, on ${plural(cross.reviewPages, "page")}, waiting in Needs review for a person to judge.` : "Nothing is waiting for a person because of it." }}</dd>
      </div>
    </dl>
    <p class="small muted" style="margin-top: 1rem; max-width: 70ch">Where they differ: IBM failed {{ plural(cross.onlyIt, "check") }} in which Alfa and axe-core report no failure, and passed {{ plural(cross.onlyScore, "check") }} in which at least one of them reports one.<template v-if="cross.unshared.passed + cross.unshared.failed"> It also settled {{ plural(cross.unshared.passed + cross.unshared.failed, "check") }} that Alfa and axe-core found nothing to test for, or could not decide: {{ fmtInt(cross.unshared.passed) }} passed and {{ fmtInt(cross.unshared.failed) }} failed.</template> The three engines test different rules, so some difference is expected, and agreement does not prove a page has no faults.<template v-if="cross.notRun"> It could not be run on {{ plural(cross.notRun, "page") }}.</template> <NuxtLink to="/trust#third">How it is used, and its measured accuracy</NuxtLink></p>
  </section>
</template>
