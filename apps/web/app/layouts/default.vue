<script setup lang="ts">
const me = useMe();
// The name and mark lead to this app's own front page; the project's site is linked in the bar at the end.
const route = useRoute();
const colorMode = useColorMode();
const { announcement, start } = useLive();
const help = useHelp();
const { homepage } = useRuntimeConfig().public;
// An editor or an auditor whose access ends within a week is told so on every page.
const endsSoon = computed(() => Boolean(me.value?.user.accessUntil && Date.parse(me.value.user.accessUntil) - Date.now() < 7 * 86_400_000));
const siteNames = useState<Record<number, string>>("site-names", () => ({}));

// The theme is the user's own, kept with their account (design §11.1).
onMounted(() => {
  if (me.value && colorMode.preference !== me.value.user.theme) colorMode.preference = me.value.user.theme;
  if (me.value && !me.value.held) start(() => siteNames.value);
});

async function setTheme(event: Event) {
  const theme = (event.target as HTMLSelectElement).value as "dark" | "light" | "system";
  colorMode.preference = theme;
  visitorTheme.value = theme;
  if (me.value) {
    me.value.user.theme = theme;
    await api("/api/auth/account", { method: "POST", body: { theme } }).catch(() => {});
  }
}

async function signOut() {
  await api("/api/auth/logout", { method: "POST", body: {} }).catch(() => {});
  window.location.assign("/login");
}

// A visitor's choice is kept by the browser (the colour-mode cookie).
const visitorTheme = ref<"dark" | "light" | "system">("dark");
onMounted(() => {
  if (!me.value && ["dark", "light", "system"].includes(colorMode.preference)) visitorTheme.value = colorMode.preference as "dark" | "light" | "system";
});

const here = (prefix: string) => (prefix === "/" ? route.path === "/" || route.path.startsWith("/sites") : route.path.startsWith(prefix));
</script>

<template>
  <div class="page">
    <a class="skip" href="#main">Skip to content</a>
    <header class="mast">
      <a class="brand" href="/"><svg class="brandmark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="1" y="1" width="6" height="22" fill="currentColor"/><rect x="10" y="10" width="13" height="13" class="brandmark-accent"/></svg>a11yblick</a>
      <nav v-if="!me?.held" aria-label="Main">
        <ul>
          <li v-if="me"><NuxtLink to="/" :aria-current="here('/') ? 'page' : undefined">Sites</NuxtLink></li>
          <li v-else><NuxtLink to="/summary" :aria-current="here('/summary') ? 'page' : undefined">Scores</NuxtLink></li>
          <li v-if="me && (me.user.role === 'editor' || seesAll(me.user.role))"><NuxtLink to="/check" :aria-current="here('/check') ? 'page' : undefined">Check one page</NuxtLink></li>
          <li v-if="me?.user.role === 'viewer'"><NuxtLink to="/admin/evidence" :aria-current="here('/admin') ? 'page' : undefined">Answers for auditors</NuxtLink></li>
          <li v-if="seesAll(me?.user.role)"><NuxtLink :to="me?.user.role === 'superadmin' ? '/admin' : '/admin/audit'" :aria-current="here('/admin') ? 'page' : undefined">Admin</NuxtLink></li>
          <li><NuxtLink to="/trust" :aria-current="here('/trust') ? 'page' : undefined">Can I trust this?</NuxtLink></li>
          <li><NuxtLink to="/proof" :aria-current="here('/proof') ? 'page' : undefined">Proof</NuxtLink></li>
          <li v-if="!me"><NuxtLink to="/verification" :aria-current="here('/verification') ? 'page' : undefined">Score verification</NuxtLink></li>
          <li><NuxtLink to="/technical" :aria-current="here('/technical') ? 'page' : undefined">Technical details</NuxtLink></li>
          <!-- Signed in, it is at the end of the page: this row is full. -->
          <li v-if="!me"><NuxtLink to="/built" :aria-current="here('/built') ? 'page' : undefined">How this was built</NuxtLink></li>
          <li v-if="me"><NuxtLink to="/security" :aria-current="here('/security') ? 'page' : undefined">Security</NuxtLink></li>
        </ul>
      </nav>
      <div v-if="!me" class="who">
        <StatusDot />
        <span>
          <label for="theme" class="sr-only">Theme</label>
          <select id="theme" class="sel" style="min-height: 1.75rem; padding: 0.1rem 0.4rem" :value="visitorTheme" @change="setTheme">
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">Match system</option>
          </select>
        </span>
        <a href="/login">Staff sign-in</a>
      </div>
      <div v-if="me" class="who">
        <StatusDot />
        <NuxtLink to="/account">Your account</NuxtLink>
        <span>
          <label for="theme" class="sr-only">Theme</label>
          <select id="theme" class="sel" style="min-height: 1.75rem; padding: 0.1rem 0.4rem" :value="me.user.theme" @change="setTheme">
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">Match system</option>
          </select>
        </span>
        <button type="button" class="linkbutton" @click="signOut">Sign out</button>
      </div>
    </header>
    <main id="main" tabindex="-1" style="outline: none">
      <!-- The summary opens with its own question, and has the box in its text. -->
      <WhatThisIs v-if="(!me && route.path !== '/summary') || route.path === '/trust' || route.path === '/proof' || route.path === '/verification' || route.path === '/technical' || route.path === '/built'" />
      <p v-if="me?.user.role === 'superadmin' && !me.held && !me.user.twoStep && route.path !== '/account'" class="notice-quiet" style="margin-top: 1.5rem">Your password alone signs you in, and a superadmin has the widest access there is here. <NuxtLink to="/account#two-step">Turn on two-step sign-in</NuxtLink>: it takes a free app on your phone and about two minutes.</p>
      <p v-if="me?.user.accessUntil && endsSoon" class="notice-quiet" style="margin-top: 1.5rem">Your access ends <AppTime :at="me.user.accessUntil" />. To have it renewed, {{ help ? `file a ticket with ${help}` : "ask the person who invited you" }}.</p>
      <slot />
    </main>
    <footer class="foot">
      <p>Automated checks find some accessibility problems, not all of them. The score counts what two rule engines can test on the pages that were scanned; it is not a statement about the whole site, and a person still has to check what a machine cannot.</p>
      <HelpDesk />
      <p><template v-if="me"><NuxtLink to="/verification">Score verification</NuxtLink> · </template><NuxtLink v-if="me" to="/built">How this was built</NuxtLink><a v-else :href="`${homepage}built/`">How this was built</a> · <a :href="homepage">About a11yblick</a></p>
    </footer>
    <BottomBar />
    <div class="sr-only" role="status" aria-live="polite">{{ announcement }}</div>
  </div>
</template>
