<script setup lang="ts">
interface U { id: number; email: string; name: string; role: "superadmin" | "admin" | "editor" | "viewer"; disabled_at: string | null; locked_until: string | null; two_step: 0 | 1 | null; created_at: string; siteIds: number[]; sessions: number | null; access_until: string | null; last_sign_in: string | null; mine: boolean; ended: boolean; daysLeft: number | null }
type Required = "admins" | "everyone" | "nobody";
interface Inv { id: number; email: string; role: string; site_ids: number[]; created_at: string; expires_at: string; status: string; mine: boolean; access_days: number | null }
const { data, refresh } = await usePageData<{ me: number; isSuper: boolean; access: { defaultDays: number; leastDays: number; mostDays: number }; twoStepRequired: Required; users: U[]; invitations: Inv[]; sites: { id: number; name: string }[] }>("/api/admin/users");
const error = ref("");
// Whoever has only the open session, and not the password, gives nobody access.
const who = useTemplateRef<{ sure: <T>(work: () => Promise<T>) => Promise<T> }>("who");
const sure = <T,>(work: () => Promise<T>) => who.value!.sure(work);
const said = ref("");
const siteName = (id: number) => data.value.sites.find((s) => s.id === id)?.name ?? `Site ${id}`;

const ROLE_MEANS: Record<U["role"], string> = {
  viewer: "Auditor: reads every site: scores, issues, files and their grades, settings, evidence and the ledger. Prints and downloads reports. Changes and starts nothing.",
  editor: "Editor: on the sites they are given, also scans what changed or single pages, passes or fails items under Needs review, writes notes, and downloads and shares reports. No full scans, no rebuilds, no settings, no false positives on issues.",
  admin: "Admin: every site, adding sites, their settings, full scans, rebuilds, false positives, and the admin screens. Invites and removes editors and auditors. Not other admins, passwords, the public summary, settings of the whole app, webhooks, or deleting a site.",
  superadmin: "Superadmin: everything.",
};
const invite = reactive({ email: "", role: "viewer", siteIds: [] as number[], accessDays: data.value.access.defaultDays as number | null });
const link = ref<{ link: string; email: string; expiresAt: string; emailed: boolean; emailWhy: string | null } | null>(null);
// A refusal of an invitation is said beside the button that asked, not at the top of the screen.
const inviteError = ref("");
const copied = ref(false);
async function sendInvite() {
  error.value = "";
  inviteError.value = "";
  link.value = null;
  copied.value = false;
  try {
    link.value = await sure(() => api("/api/admin/invitations", { method: "POST", body: { ...invite } }));
    invite.email = "";
    invite.accessDays = data.value.access.defaultDays;
    await refresh();
  } catch (e) {
    inviteError.value = (e as Error).message === "There is already an account with that email address." ? "There is already an account with that email address, so no invitation was made. Use an address that has no account here." : `No invitation was made: ${(e as Error).message}`;
  }
}
async function copy() {
  if (!link.value) return;
  await navigator.clipboard.writeText(link.value.link);
  copied.value = true;
}
// Send a waiting invitation again: a new link for the same person, role and sites.
// The earlier link stops working, since a link is never kept to be shown twice.
const notice = ref<HTMLElement | null>(null);
async function again(inv: Inv) {
  error.value = "";
  inviteError.value = "";
  link.value = null;
  copied.value = false;
  try {
    link.value = await sure(() => api("/api/admin/invitations", { method: "POST", body: { email: inv.email, role: inv.role, siteIds: inv.site_ids, ...(inv.access_days || data.value.isSuper ? { accessDays: inv.access_days } : {}) } }));
    await refresh();
    await nextTick();
    notice.value?.focus();
  } catch (e) {
    inviteError.value = `No invitation was made: ${(e as Error).message}`;
  }
}
async function revoke(inv: Inv) {
  await api(`/api/admin/invitations/${inv.id}`, { method: "DELETE" }).catch((e) => (error.value = (e as Error).message));
  await refresh();
}

// Who must use two-step sign-in. Whoever must and has not set it up gets only their own account page until then.
const required = ref<Required>(data.value.twoStepRequired);
const REQUIRED_MEANS: Record<Required, string> = { admins: "Superadmins and admins", everyone: "Everyone", nobody: "No one: each person chooses" };
const without = computed(() => data.value.users.filter((u) => !u.disabled_at && !u.two_step && (required.value === "everyone" || (required.value === "admins" && seesAll(u.role)))));
async function require() {
  error.value = "";
  said.value = "";
  try {
    await sure(() => api("/api/admin/two-step", { method: "PUT", body: { required: required.value } }));
    said.value = `Saved. Two-step sign-in is required of: ${REQUIRED_MEANS[required.value].toLowerCase()}.`;
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  }
}

// Everyone, widest access first; among editors and auditors, whose access ends first.
const RANK: Record<U["role"], number> = { superadmin: 0, admin: 1, editor: 2, viewer: 3 };
const people = computed(() => [...data.value.users].sort((a, b) => RANK[a.role] - RANK[b.role] || (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.name.localeCompare(b.name)));
const getsIn = (u: U) => !u.disabled_at && !u.ended;
const counts = computed(() => (["superadmin", "admin", "editor", "viewer"] as const).map((role) => ({ role, n: data.value.users.filter((u) => u.role === role && getsIn(u)).length })));
const SOON = 7;
const endingSoon = computed(() => data.value.users.filter((u) => getsIn(u) && u.daysLeft !== null && u.daysLeft <= SOON).length);
const shutOut = computed(() => data.value.users.filter((u) => !getsIn(u)).length);
// Revoking takes a second press, in the row itself; it can be undone there too.
const revoking = ref<number | null>(null);
const sureBox = ref<HTMLElement[] | null>(null);
async function askRevoke(u: U) {
  editing.value = null;
  revoking.value = u.id;
  await nextTick();
  sureBox.value?.[0]?.focus();
}
async function takeAway(u: U) {
  await change(u, { disabled: true }, `Access revoked: ${u.name} was signed out and cannot sign in.`);
  revoking.value = null;
}
const giveBack = (u: U) => change(u, { disabled: false, ...(u.ended ? { accessDays: data.value.access.defaultDays } : {}) }, u.ended ? `${u.name} has access again, for ${plural(data.value.access.defaultDays, "day")} from today.` : `${u.name} can sign in again.`);

const editing = ref<number | null>(null);
const edit = reactive({ name: "", role: "viewer" as U["role"], siteIds: [] as number[], accessDays: "keep" as "keep" | number | null });
// The lengths offered; a superadmin's own number is one of them once typed.
const temporary = (role: string) => role === "editor" || role === "viewer";
const roles = computed(() => (["viewer", "editor", "admin", "superadmin"] as const).filter((r) => data.value.isSuper || temporary(r)));
const LENGTHS = [3, 7, 10, 14, 30, 60, 90, 180, 365];
const lengths = computed(() => [...new Set([...LENGTHS.filter((d) => d >= data.value.access.leastDays && d <= data.value.access.mostDays), data.value.access.defaultDays])].sort((a, b) => a - b).filter((d) => data.value.isSuper || d === data.value.access.defaultDays));
// A link for someone who has forgotten the password; what became of it is said beside the button.
const reset = ref<{ link: string; email: string; emailed: boolean; emailWhy: string | null } | null>(null);
const resetError = ref("");
const resetBox = ref<HTMLElement[] | null>(null);
async function forgotten(u: U) {
  reset.value = null;
  resetError.value = "";
  try {
    reset.value = await sure(() => api(`/api/admin/users/${u.id}/reset`, { method: "POST", body: {} }));
    await nextTick();
    resetBox.value?.[0]?.focus();
  } catch (e) {
    resetError.value = `No link was made: ${(e as Error).message}`;
  }
}
function open(u: U) {
  revoking.value = null;
  reset.value = null;
  resetError.value = "";
  editing.value = u.id;
  Object.assign(edit, { name: u.name, role: u.role, siteIds: [...u.siteIds], accessDays: "keep" });
}
async function change(u: U, body: Record<string, unknown>, done: string) {
  error.value = "";
  said.value = "";
  try {
    await sure(() => api(`/api/admin/users/${u.id}`, { method: "POST", body }));
    said.value = done;
    editing.value = null;
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
</script>

<template>
  <div>
    <AdminNav title="People" />
    <ConfirmPerson ref="who" />
    <p v-if="said" class="notice-quiet" role="status" style="margin-top: 1.5rem">{{ said }}</p>
    <p v-if="error" class="error" role="alert" style="margin-top: 1.5rem">{{ error }}</p>

    <section class="section panel" aria-labelledby="u-h">
      <h2 id="u-h">Who has access</h2>
      <dl class="who-counts">
        <div v-for="c in counts" :key="c.role" :data-role="c.role"><dt>{{ c.n === 1 ? roleWord(c.role) : `${roleWord(c.role)}s` }}</dt><dd>{{ fmtInt(c.n) }}</dd></div>
        <div :data-soon="endingSoon > 0"><dt>Ending within {{ SOON }} days</dt><dd>{{ fmtInt(endingSoon) }}</dd></div>
        <div><dt>Revoked or ended</dt><dd>{{ fmtInt(shutOut) }}</dd></div>
      </dl>
      <p class="small muted" style="max-width: 44rem">Access of editors and auditors ends by itself unless a superadmin sets no end. Admins and superadmins have no end date. Revoking signs a person out at once; the account, and the record of what they did, stay.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t who">
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Person</th><th scope="col">Level</th><th scope="col">Sites</th><th scope="col">Access left</th><th scope="col">Last signed in</th><th scope="col">Actions</th></tr></thead>
          <tbody>
            <template v-for="(u, nth) in people" :key="u.id">
              <tr :data-shut="!getsIn(u)">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row"><span class="who-name">{{ u.name }}</span><template v-if="u.id === data.me"> (you)</template><div class="small muted" style="font-weight: 400">{{ u.email }}</div></th>
                <td><span class="who-level" :data-role="u.role">{{ roleWord(u.role) }}</span></td>
                <td class="small">{{ readsAll(u.role) ? "All sites" : u.siteIds.map(siteName).join(", ") || "None yet" }}</td>
                <td>
                  <strong v-if="u.disabled_at" class="who-out">Revoked</strong>
                  <strong v-else-if="u.ended" class="who-out">Ended</strong>
                  <span v-else-if="u.daysLeft !== null" class="who-days" :data-soon="u.daysLeft <= SOON"><b>{{ fmtInt(u.daysLeft) }}</b> {{ u.daysLeft === 1 ? "day" : "days" }}</span>
                  <span v-else>No end date</span>
                  <div v-if="u.disabled_at" class="small muted"><AppTime :at="u.disabled_at" format="short" /></div>
                  <div v-else-if="u.access_until" class="small muted">{{ u.ended ? "On" : "Until" }} <AppTime :at="u.access_until" format="short" /></div>
                </td>
                <td class="small">
                  <AppTime v-if="u.last_sign_in" :at="u.last_sign_in" format="short" /><template v-else>Not recorded</template>
                  <template v-if="u.mine">
                    <div v-if="u.sessions">{{ plural(u.sessions, "open session") }}</div>
                    <div>Two-step sign-in {{ u.two_step ? "on" : "off" }}</div>
                    <div v-if="u.locked_until && u.locked_until > new Date().toISOString()">Sign-in locked until <AppTime :at="u.locked_until" format="short" /></div>
                  </template>
                </td>
                <td>
                  <div v-if="u.mine" class="who-do">
                    <template v-if="u.id !== data.me">
                      <button v-if="getsIn(u)" type="button" class="who-revoke" :aria-expanded="revoking === u.id" @click="revoking === u.id ? (revoking = null) : askRevoke(u)">Revoke<span class="sr-only"> the access of {{ u.name }}</span></button>
                      <UButton v-else size="sm" color="neutral" variant="outline" @click="giveBack(u)">{{ u.ended ? `Renew for ${plural(data.access.defaultDays, "day")}` : "Restore" }}<span class="sr-only">: {{ u.name }}</span></UButton>
                    </template>
                    <button type="button" class="linkbutton" :aria-expanded="editing === u.id" @click="editing === u.id ? (editing = null) : open(u)">Change<span class="sr-only"> {{ u.name }}</span></button>
                  </div>
                  <span v-else class="small muted">A superadmin’s to change</span>
                </td>
              </tr>
              <tr v-if="revoking === u.id">
                <td colspan="7" class="who-sure">
                  <div ref="sureBox" tabindex="-1" role="group" :aria-label="`Revoke the access of ${u.name}`">
                    <p><strong>Revoke the access of {{ u.name }} ({{ roleWord(u.role) }})?</strong> They are signed out at once and cannot sign in again until the access is restored here.</p>
                    <div class="who-do"><button type="button" class="who-revoke" @click="takeAway(u)">Yes, revoke</button><button type="button" class="linkbutton" @click="revoking = null">Cancel</button></div>
                  </div>
                </td>
              </tr>
              <tr v-if="editing === u.id">
                <td colspan="7" style="background: var(--bg-2); padding: 1.25rem">
                  <form class="form" @submit.prevent="change(u, { name: edit.name, role: edit.role, siteIds: edit.siteIds, ...(temporary(edit.role) && edit.accessDays !== 'keep' ? { accessDays: edit.accessDays } : {}) }, `${u.name} was changed.`)">
                    <div class="field"><label :for="`n-${u.id}`">Name</label><input :id="`n-${u.id}`" v-model="edit.name" class="inp full" required /></div>
                    <div class="field"><label :for="`r-${u.id}`">Role</label>
                      <select :id="`r-${u.id}`" v-model="edit.role" class="sel"><option v-for="r in roles" :key="r" :value="r">{{ roleWord(r) }}</option></select></div>
                    <p class="hint" style="max-width: 34rem">{{ ROLE_MEANS[edit.role] }}</p>
                    <fieldset v-if="!readsAll(edit.role)"><legend class="label">Sites</legend>
                      <label v-for="s in data.sites" :key="s.id" class="check"><input v-model="edit.siteIds" type="checkbox" :value="s.id" /> {{ s.name }}</label>
                      <p v-if="data.sites.length === 0" class="small muted">There are no sites yet.</p>
                    </fieldset>
                    <div v-if="temporary(edit.role)" class="field"><label :for="`d-${u.id}`">Access</label>
                      <select :id="`d-${u.id}`" v-model="edit.accessDays" class="sel"><option value="keep">{{ temporary(u.role) ? "Leave as it is" : `${plural(data.access.defaultDays, "day")} from today` }}</option><option v-for="d in lengths" :key="d" :value="d">{{ plural(d, "day") }} from today</option><option v-if="data.isSuper" :value="null">No end date</option></select></div>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
                      <UButton type="submit">Save</UButton>
                      <UButton v-if="u.sessions" type="button" color="neutral" variant="outline" @click="change(u, { signOut: true }, `${u.name} was signed out.`)">Sign them out</UButton>
                      <UButton v-if="data.isSuper && u.locked_until && u.locked_until > new Date().toISOString()" type="button" color="neutral" variant="outline" @click="change(u, { unlock: true }, `${u.name} can sign in again.`)">Lift the sign-in lock</UButton>
                      <UButton v-if="data.isSuper && u.id !== data.me && !u.disabled_at && !u.ended" type="button" color="neutral" variant="outline" @click="forgotten(u)">Make a link for a new password</UButton>
                      <UButton v-if="data.isSuper && u.two_step && u.id !== data.me" type="button" color="neutral" variant="outline" @click="change(u, { twoStepOff: true }, `Two-step sign-in is off for ${u.name}, who was signed out. Their password alone signs them in until they set it up again.`)">Turn off two-step sign-in (lost phone)</UButton>
                    </div>
                    <p v-if="data.isSuper && u.id !== data.me" class="hint">Forgotten password: the link lets {{ u.name }} choose a new one. It works once, for a day, and signs them out everywhere when it is used. It does not turn off two-step sign-in.</p>
                    <p v-if="resetError" class="error" role="alert">{{ resetError }}</p>
                    <div v-if="reset" ref="resetBox" class="notice" role="status" tabindex="-1" style="max-width: none">
                      <p style="margin-bottom: 0.4rem"><template v-if="reset.emailed"><strong>Sent to {{ reset.email }} through the mail service.</strong> If it does not arrive, pass on this link, which is shown only now.</template><template v-else><strong v-if="reset.emailWhy">Not emailed: {{ reset.emailWhy }} </strong>Send this link to {{ reset.email }}. It is shown only now.</template> Make sure the request really came from them.</p>
                      <pre class="snippet" tabindex="0" aria-label="Link to choose a new password" style="user-select: all; white-space: pre-wrap; overflow-wrap: anywhere">{{ reset.link }}</pre>
                    </div>
                  </form>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="data.isSuper" class="section panel grid12" aria-labelledby="t-h">
      <div class="col-4">
        <h2 id="t-h">Two-step sign-in</h2>
        <p class="small muted">After the password, a code from a free app on the person’s phone. Someone who must use it and has not set it up can sign in, but only their own account page opens until they have.</p>
      </div>
      <form class="col-8 form" @submit.prevent="require">
        <div class="field"><label for="t-who">Who must use it</label>
          <select id="t-who" v-model="required" class="sel" aria-describedby="t-now"><option v-for="(means, who) in REQUIRED_MEANS" :key="who" :value="who">{{ means }}</option></select>
          <p id="t-now" class="hint">{{ required === "nobody" ? "An account without it is protected by its password alone." : without.length ? `Not set up yet: ${without.map((u) => u.name).join(", ")}.` : "All of them have set it up." }}</p>
        </div>
        <div><UButton type="submit" :disabled="required === data.twoStepRequired">Save</UButton></div>
      </form>
    </section>

    <section class="section panel grid12" aria-labelledby="i-h">
      <div class="col-4">
        <h2 id="i-h">Invite someone</h2>
        <p class="small muted">There is no public sign-up. You get a link to pass on, and where this instance has email set up the person is sent it too. It works once, for seven days.</p>
      </div>
      <div class="col-8">
        <form class="form" @submit.prevent="sendInvite">
          <div class="field"><label for="i-email">Email address</label><input id="i-email" v-model="invite.email" class="inp full" type="email" required autocapitalize="none" /></div>
          <div class="field"><label for="i-role">Role</label><select id="i-role" v-model="invite.role" class="sel"><option v-for="r in roles" :key="r" :value="r">{{ roleWord(r) }}</option></select></div>
          <p class="hint" style="max-width: 34rem">{{ ROLE_MEANS[invite.role as U["role"]] }}</p>
          <div v-if="temporary(invite.role)" class="field"><label for="i-days">Access lasts</label>
            <select id="i-days" v-model="invite.accessDays" class="sel" aria-describedby="i-days-h"><option v-for="d in lengths" :key="d" :value="d">{{ plural(d, "day") }}</option><option v-if="data.isSuper" :value="null">No end date</option></select>
            <p id="i-days-h" class="hint">Counted from the day they accept. Then the account signs nobody in, until it is given more time under Change.{{ data.isSuper ? "" : " A superadmin can choose another length." }}</p></div>
          <fieldset v-if="!readsAll(invite.role) && data.sites.length"><legend class="label">Sites</legend>
            <label v-for="s in data.sites" :key="s.id" class="check"><input v-model="invite.siteIds" type="checkbox" :value="s.id" /> {{ s.name }}</label>
          </fieldset>
          <div><UButton type="submit">Make the invitation link</UButton></div>
          <p v-if="inviteError" class="error" role="alert" style="margin: 0">{{ inviteError }}</p>
        </form>
        <div v-if="link" ref="notice" class="notice" role="status" tabindex="-1" style="margin-top: 1.5rem; max-width: none">
          <p style="margin-bottom: 0.4rem"><template v-if="link.emailed"><strong>Sent to {{ link.email }} through the mail service.</strong> Their mail system may still hold or refuse it: if it does not arrive, pass on this link, which is shown only now.</template><template v-else><strong v-if="link.emailWhy">Not emailed: {{ link.emailWhy }} </strong>Send this link to {{ link.email }}. It is shown only now.</template></p>
          <pre class="snippet" tabindex="0" style="user-select: all; white-space: pre-wrap; overflow-wrap: anywhere; max-width: 100%">{{ link.link }}</pre>
          <p style="margin: 0.6rem 0 0"><UButton size="sm" color="neutral" variant="outline" @click="copy">{{ copied ? "Copied" : "Copy the link" }}</UButton></p>
        </div>
      </div>
    </section>

    <section v-if="data.invitations.length" class="section panel" aria-labelledby="il-h">
      <h2 id="il-h">Invitations</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">For</th><th scope="col">Level</th><th scope="col">Access</th><th scope="col">Status</th><th scope="col">Made</th><th scope="col">Expires</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>
            <tr v-for="(inv, nth) in data.invitations" :key="inv.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row">{{ inv.email }}</th><td>{{ roleWord(inv.role) }}</td><td>{{ inv.access_days ? plural(inv.access_days, "day") : "No end date" }}</td><td>{{ inv.status }}</td>
              <td><AppTime :at="inv.created_at" format="date" /></td><td><AppTime :at="inv.expires_at" format="date" /></td>
              <td><template v-if="inv.status === 'waiting' && inv.mine"><button type="button" class="linkbutton" @click="again(inv)">Send again<span class="sr-only"> to {{ inv.email }}</span></button> · <button type="button" class="linkbutton" @click="revoke(inv)">Revoke<span class="sr-only"> the invitation for {{ inv.email }}</span></button></template></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
