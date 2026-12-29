<script setup lang="ts">
// What people approved on a site, by whom and when, for an auditor or a
// lawyer (design §10.8). One row is one decision, whatever it covers.
import type { Approval, Approvals, ApprovedPlace, ElsewhereItem } from "@a11yblick/db";

const route = useRoute();
const id = Number(route.params.id);
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; at: string; pageSize: number; one: { act: Approval; total: number; places: ApprovedPlace[] } | null; list: Approvals | null; content: (ElsewhereItem & { called: string })[] }>(() => {
  const query = new URLSearchParams(Object.entries(route.query).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  return `/api/sites/${id}/approvals${query.size ? `?${query}` : ""}`;
});
const mayDownload = useMayDownload();
const start = computed(() => (Math.max(1, Number(route.query.page ?? 1) || 1) - 1) * data.value.pageSize);
const csv = computed(() => `/api/sites/${id}/export/manual-approvals.csv${typeof route.query.by === "string" ? `?by=${encodeURIComponent(route.query.by)}` : ""}`);
const decision = (a: Approval) => (a.kind === "pass" ? "Judged a pass" : "Marked a false positive");
const how = (a: Approval) =>
  a.kind === "false-positive" ? "An engine reported a failure, and this person recorded that it is wrong."
  : a.basis === "measured" ? "Given to many at once: the measured contrast meets the ratio."
  : a.basis === "symbol" ? "Given to many at once: each shows only a symbol, and has a name in words."
  : a.basis === "focus" ? "Given to many at once: each changed clearly in pictures when it got keyboard focus."
  : a.basis === "alike" ? "Given to a group of elements built the same way."
  : a.basis === "cross" ? "Given to a group of elements built the same way, which only the third engine, IBM’s, asked about."
  : a.basis === "picture" ? "Given to many at once: images the scanner could not read, seen side by side."
  : a.items > 1 ? "Given to this one element, on each page it was on." : "Given to this one element.";
const covers = (a: Approval) => `${plural(a.elements, "element")} on ${plural(a.pages, "page")}`;
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Manual approvals" />
    <template v-if="data.one">
      <p class="noprint"><NuxtLink :to="{ query: {} }">All manual approvals</NuxtLink></p>
      <section class="section panel" aria-labelledby="act-h">
        <h2 id="act-h">{{ data.one.act.title }}</h2>
        <dl class="facts">
          <div><dt>Decision</dt><dd>{{ decision(data.one.act) }}</dd></div>
          <div><dt>By</dt><dd style="overflow-wrap: anywhere">{{ data.one.act.by ?? "Not recorded" }}</dd></div>
          <div><dt>When</dt><dd><AppTime v-if="data.one.act.at" :at="data.one.act.at" /><template v-else>Not recorded</template></dd></div>
          <div><dt>Covers</dt><dd>{{ covers(data.one.act) }}</dd></div>
          <div v-if="data.one.act.criteria.length"><dt>WCAG</dt><dd class="num">{{ data.one.act.criteria.join(", ") }}</dd></div>
        </dl>
        <p>{{ how(data.one.act) }}<template v-if="data.one.act.reason"> Reason given: “{{ data.one.act.reason }}”</template></p>
        <p v-if="data.one.act.issueId"><NuxtLink :to="`/issues/${data.one.act.issueId}`">Open the issue</NuxtLink></p>
      </section>
      <Pager :total="data.one.total" :page-size="data.pageSize" what="elements on a page" above />
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Every element this approval covers, on each page</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Page and element</th><th scope="col">Still on the page</th></tr></thead>
          <tbody>
            <tr v-for="(p, i) in data.one.places" :key="i">
              <td class="count num">{{ fmtInt(start + i + 1) }}</td>
              <td class="wide"><PageLink :id="p.pageId" :url="p.url" /><div class="mono muted" style="overflow-wrap: anywhere">{{ p.nodePath ?? "The page as a whole" }}</div><pre v-if="p.snippet" class="snippet">{{ p.snippet }}</pre></td>
              <td>{{ p.present ? "Yes, at the last scan of the page" : "No longer reported there" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :total="data.one.total" :page-size="data.pageSize" what="elements on a page" />
    </template>
    <template v-else-if="data.list">
      <section class="section panel" aria-labelledby="approvals-h">
        <h2 id="approvals-h">{{ data.list.total ? `${plural(data.list.total, "approval")}, covering ${plural(data.list.items, "item")}` : "No manual approval stands" }}</h2>
        <div class="twocol">
          <p style="margin-top: 0">An approval is a person’s decision that something the engines questioned or reported is not a failure. It is either a question in Needs review judged a pass, or a reported failure marked as a false positive. Each row is one decision, with the account that made it and the date and time set by the server.</p>
          <p style="margin-top: 0">The list shows the approvals that stand on <AppTime :at="data.at" />. One that a person took back is not listed; administrators find it in the audit log. Pages set aside and results judged a failure are listed under <NuxtLink :to="`/sites/${id}/evidence`">For auditors</NuxtLink>.</p>
        </div>
        <p v-if="mayDownload && data.list.total" class="noprint" style="margin-bottom: 0"><UButton :to="csv" external download color="neutral" variant="outline">Download every element approved (CSV)</UButton></p>
      </section>
      <div v-if="data.list.people.length > 1" class="filters"><FilterSelect name="by" label="Approved by" all="Anyone" :options="data.list.people.map((p) => ({ value: p, label: p }))" /></div>
      <template v-if="data.list.total">
        <Pager :total="data.list.total" :page-size="data.pageSize" what="approvals" above />
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Manual approvals, the newest first</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">What was approved</th><th scope="col">Decision</th><th scope="col">By</th><th scope="col">When</th><th scope="col">Covers</th></tr></thead>
            <tbody>
              <tr v-for="(a, i) in data.list.rows" :key="a.key">
                <td class="count num">{{ fmtInt(start + i + 1) }}</td>
                <th scope="row">{{ a.title }}<div v-if="a.criteria.length" class="small muted num" style="font-weight: 400">{{ a.criteria.join(", ") }}</div></th>
                <td class="wide"><strong>{{ decision(a) }}.</strong> {{ how(a) }}<div v-if="a.reason">Reason given: “{{ a.reason }}”</div></td>
                <td style="overflow-wrap: anywhere; min-width: 11rem">{{ a.by ?? "Not recorded" }}</td>
                <td><AppTime v-if="a.at" :at="a.at" /><template v-else>Not recorded</template></td>
                <td><NuxtLink :to="{ query: { act: a.key } }">{{ covers(a) }}<span class="sr-only">: {{ a.title }}, approval {{ start + i + 1 }}</span></NuxtLink><div v-if="a.gone" class="small muted">{{ a.gone === a.items ? "None is reported there any more" : `${fmtInt(a.gone)} no longer reported there` }}</div></td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pager :total="data.list.total" :page-size="data.pageSize" what="approvals" />
      </template>
      <ContentRecord :site-id="id" :items="data.content" />
      <section v-if="data.list.endedTotal" class="section panel" aria-labelledby="ended-h">
        <h2 id="ended-h" style="font-size: 1.375rem">Ended by a later scan</h2>
        <p>An approval given to many at once holds only while the elements stay as they were. A completed scan found a difference in these, so the question is open again and waits in <NuxtLink :to="`/sites/${id}/review`">Needs review</NuxtLink>.<template v-if="data.list.endedTotal > data.list.ended.length"> The newest {{ fmtInt(data.list.ended.length) }} of {{ fmtInt(data.list.endedTotal) }} are listed.</template></p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Approvals ended by a later scan</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">What had been approved</th><th scope="col">By</th><th scope="col">When</th><th scope="col">Ended by the scan of</th><th scope="col" class="num">Items</th></tr></thead>
            <tbody>
              <tr v-for="(e, i) in data.list.ended" :key="i">
                <td class="count num">{{ i + 1 }}</td>
                <th scope="row">{{ e.title }}</th>
                <td style="overflow-wrap: anywhere; min-width: 11rem">{{ e.by }}</td>
                <td><AppTime :at="e.at" /></td>
                <td><NuxtLink :to="`/scans/${e.scan}`"><AppTime :at="e.on" /></NuxtLink></td>
                <td class="num">{{ fmtInt(e.items) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
