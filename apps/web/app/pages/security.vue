<script setup lang="ts">
// Where each finding was, as the file in the public source.
const source = useSource();
const repository = (useRuntimeConfig().public as unknown as { repository: string }).repository;
const commit = (sha: string) => `${repository}/commit/${encodeURIComponent(sha)}`;
const files = (where: string | undefined) => (where ?? "").split(",").map((part) => part.trim()).filter(Boolean);
// A file, not a folder or a prefix: it has an extension, or is one of the build files that have none.
const isPath = (file: string) => /^[\w@.\-\[\]/]+(\.[a-z]+|\/(Caddyfile|Dockerfile))$/i.test(file);
// The security audits, newest first: the newest open, the others folded.
// Written from security/audits.json, as the README's section is.
useHead({ title: "Security · a11yblick" });
interface Finding { id: string; severity: string; title: string; finding: string; mitigation: string; status: string; where: string }
interface Audit { id: string; date: string; number: number; title: string; audited: string; fixed: string | null; scope: string; method: string; result: string; findings: Finding[]; held: string[] }
const { data } = await usePageData<{ audits: Audit[] }>("/api/security");
const count = (a: Audit, severity: string) => a.findings.filter((f) => f.severity === severity).length;
const open = (a: Audit) => a.findings.filter((f) => f.status === "Open").length;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const latest = computed(() => data.value.audits[0]);
// Every figure is counted from the whole record; none is typed.
const findings = computed(() => data.value.audits.flatMap((a) => a.findings));
const stillOpen = computed(() => findings.value.filter((f) => f.status === "Open"));
const fixed = computed(() => findings.value.filter((f) => f.status === "Fixed").length);
const reduced = computed(() => findings.value.length - fixed.value - stillOpen.value.length);
const openSerious = computed(() => stillOpen.value.filter((f) => f.severity === "Critical" || f.severity === "High").length);
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">Red team and blue team</p>
      <h1>Security audits</h1>
    </div>
    <section class="section grid12">
      <div class="col-4">
        <h2>How it is audited</h2>
      </div>
      <div class="col-8">
        <p class="lede">Each week in which the code has changed, a11yblick is attacked and then repaired, and the result is written down here.</p>
        <p>The red team reads the code as an adversary would and reports what it can break, with the request that breaks it. The blue team fixes each finding and adds a test that fails on the old code. Nothing critical or high may be left open in a release. Every audit stays on this page, newest first.</p>
        <dl v-if="latest" class="facts" style="margin-top: 1.5rem">
          <div><dt>Audits</dt><dd class="figure">{{ data.audits.length }}</dd></div>
          <div><dt>Latest</dt><dd style="font-weight: 700">{{ day(latest.date) }}</dd></div>
          <div><dt>Findings</dt><dd class="figure">{{ findings.length }}</dd><dd class="small muted">{{ fixed }} fixed<template v-if="reduced">, {{ reduced }} mitigated or accepted</template></dd></div>
          <div><dt>Open findings</dt><dd class="figure">{{ stillOpen.length }}</dd><dd class="small muted">{{ openSerious || "none" }} critical or high</dd></div>
        </dl>
      </div>
    </section>

    <details v-for="(a, i) in data.audits" :key="a.id" class="audit" :open="i === 0">
      <summary>
        <span class="audit-date">{{ day(a.date) }}</span>
        <span class="audit-title">{{ a.title }}</span>
        <span class="small muted">{{ count(a, "Critical") }} critical · {{ count(a, "High") }} high · {{ count(a, "Medium") }} medium · {{ count(a, "Low") }} low · {{ count(a, "Informational") }} informational · {{ open(a) }} open</span>
      </summary>
      <div class="audit-body">
        <p class="lede">{{ a.result }}</p>
        <dl class="plainfacts">
          <div><dt>Audited</dt><dd>commit <a :href="commit(a.audited)" rel="noreferrer" class="mono">{{ a.audited }}</a><template v-if="a.fixed">; fixes in <a :href="commit(a.fixed)" rel="noreferrer" class="mono">{{ a.fixed }}</a></template></dd></div>
          <div><dt>Scope</dt><dd>{{ a.scope }}</dd></div>
          <div><dt>Method</dt><dd>{{ a.method }}</dd></div>
        </dl>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Findings of the audit of {{ day(a.date) }}, and what was done about each</caption>
            <thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Finding</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead>
            <tbody>
              <tr v-for="f in a.findings" :key="f.id">
                <td class="mono">{{ f.id }}</td>
                <td class="nowrap">{{ f.severity }}</td>
                <th scope="row" class="wide"><span style="font-weight: 700">{{ f.title }}.</span> <span style="font-weight: 400">{{ f.finding }}</span><div class="small mono" style="font-weight: 400; overflow-wrap: anywhere"><template v-for="(file, n) in files(f.where)" :key="file">{{ n ? ", " : "" }}<a v-if="isPath(file)" :href="source(file, a.fixed ?? undefined)" rel="noreferrer">{{ file }}</a><template v-else>{{ file }}</template></template></div></th>
                <td class="wide">{{ f.mitigation }}</td>
                <td class="nowrap finding-status" :data-status="f.status">{{ f.status }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h3 style="margin-top: 2rem">What was attacked and held</h3>
        <ul class="plainlist"><li v-for="line in a.held" :key="line">{{ line }}</li></ul>
      </div>
    </details>
  </div>
</template>
