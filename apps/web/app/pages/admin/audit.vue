<script setup lang="ts">
interface Row { id: number; at: string; actor: string; action: string; target: string | null; detail: Record<string, unknown>; ip: string | null }
const route = useRoute();
const { data } = await usePageData<{ total: number; start: number; rows: Row[]; more: number | null }>("/api/admin/audit", () => ({ before: route.query.before, action: route.query.action }));
// What an entry is about, as somewhere to go: the site, scan, finding, page or person.
const where = (target: string | null): string | null => {
  const [kind, n] = (target ?? "").split(":");
  if (!kind || !/^\d+$/.test(n ?? "")) return kind === "invitation" || kind === "user" ? "/admin" : null;
  return ({ site: `/sites/${n}`, scan: `/scans/${n}`, issue: `/issues/${n}`, page: `/pages/${n}`, user: "/admin", invitation: "/admin" } as Record<string, string>)[kind] ?? null;
};
const detail = (d: Record<string, unknown>) => Object.entries(d).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(" · ");
</script>

<template>
  <div>
    <AdminNav title="Audit log" />
    <p class="lede" style="padding-top: 1.75rem">Who did what, and when: sign-ins, scans, settings, decisions about issues, changes to accounts. Entries cannot be edited or removed in the app.</p>
    <div class="filters"><FilterSearch label="Action starts with" name="action" /></div>
    <nav class="pager pager-top" aria-label="Pages of the audit log, above the list">
      <span class="num muted">{{ data.rows.length ? `${fmtInt(data.start + 1)}–${fmtInt(data.start + data.rows.length)} of ` : "" }}{{ plural(data.total, "entry", "entries") }}</span>
      <NuxtLink v-if="route.query.before" :to="{ query: { ...route.query, before: undefined } }">Newest</NuxtLink>
      <NuxtLink v-if="data.more" :to="{ query: { ...route.query, before: data.more } }" rel="next">Older</NuxtLink>
    </nav>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">On</th><th scope="col">Detail</th><th scope="col">From</th></tr></thead>
        <tbody>
          <tr v-for="(r, nth) in data.rows" :key="r.id">
            <td class="count num">{{ fmtInt(data.start + nth + 1) }}</td>
            <th scope="row" style="font-weight: 400"><AppTime :at="r.at" /></th>
            <td>{{ r.actor }}</td><td class="mono"><NuxtLink :to="{ query: { action: r.action } }" :aria-label="`Every entry of ${r.action}`">{{ r.action }}</NuxtLink></td><td class="mono"><NuxtLink v-if="where(r.target)" :to="where(r.target)!">{{ r.target }}</NuxtLink><template v-else>{{ r.target ?? "" }}</template></td>
            <td class="small wide">{{ detail(r.detail) }}</td><td class="mono small">{{ r.ip ?? "" }}</td>
          </tr>
          <tr v-if="data.rows.length === 0"><td colspan="7">No entry.</td></tr>
        </tbody>
      </table>
    </div>
    <nav class="pager" aria-label="Pages of the audit log, below the list">
      <span class="num muted">{{ data.rows.length ? `${fmtInt(data.start + 1)}–${fmtInt(data.start + data.rows.length)} of ` : "" }}{{ plural(data.total, "entry", "entries") }}</span>
      <NuxtLink v-if="route.query.before" :to="{ query: { ...route.query, before: undefined } }">Newest</NuxtLink>
      <NuxtLink v-if="data.more" :to="{ query: { ...route.query, before: data.more } }" rel="next">Older</NuxtLink>
    </nav>
  </div>
</template>
