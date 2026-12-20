<script setup lang="ts">
const me = useMe();
const route = useRoute();
const colorMode = useColorMode();
const { announcement, start } = useLive();
const siteNames = useState<Record<number, string>>("site-names", () => ({}));

// The theme is the user's own, kept with their account (design §11.1).
onMounted(() => {
  if (me.value && colorMode.preference !== me.value.user.theme) colorMode.preference = me.value.user.theme;
  if (me.value) start(() => siteNames.value);
});

async function setTheme(event: Event) {
  const theme = (event.target as HTMLSelectElement).value as "dark" | "light" | "system";
  colorMode.preference = theme;
  if (me.value) {
    me.value.user.theme = theme;
    await api("/api/auth/account", { method: "POST", body: { theme } }).catch(() => {});
  }
}

async function signOut() {
  await api("/api/auth/logout", { method: "POST", body: {} }).catch(() => {});
  window.location.assign("/login");
}

const here = (prefix: string) => (prefix === "/" ? route.path === "/" || route.path.startsWith("/sites") : route.path.startsWith(prefix));
</script>

<template>
  <div class="page">
    <a class="skip" href="#main">Skip to content</a>
    <header class="mast">
      <NuxtLink class="brand" to="/">a11yblick</NuxtLink>
      <nav aria-label="Main">
        <ul>
          <li><NuxtLink to="/" :aria-current="here('/') ? 'page' : undefined">Sites</NuxtLink></li>
          <li v-if="me?.user.role === 'admin'"><NuxtLink to="/admin" :aria-current="here('/admin') ? 'page' : undefined">Admin</NuxtLink></li>
          <li><NuxtLink to="/trust" :aria-current="here('/trust') ? 'page' : undefined">Can I trust this?</NuxtLink></li>
          <li><NuxtLink to="/about" :aria-current="here('/about') ? 'page' : undefined">About</NuxtLink></li>
        </ul>
      </nav>
      <div v-if="me" class="who">
        <NuxtLink to="/account">{{ me.user.name }}</NuxtLink>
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
      <slot />
    </main>
    <footer class="foot">
      <p>Automated checks find some accessibility problems, not all of them. The score counts what two rule engines can test on the pages that were scanned; it is not a statement about the whole site, and a person still has to check what a machine cannot.</p>
    </footer>
    <div class="sr-only" role="status" aria-live="polite">{{ announcement }}</div>
  </div>
</template>
