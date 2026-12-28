<script setup lang="ts">
const props = defineProps<{ title: string }>();
const route = useRoute();
// People and the public summary are a superadmin's.
const me = useMe();
useHead({ title: `${props.title} · ${seesAll(me.value?.user.role) ? "Admin · " : ""}a11yblick` });
const links = [
  { to: "/admin", label: "People", only: true },
  { to: "/admin/audit", label: "Audit log", only: false },
  { to: "/admin/evidence", label: "Answers for auditors", only: false },
  { to: "/admin/public", label: "Public summary", only: true },
  { to: "/admin/system", label: "System", only: false },
].filter((l) => (seesAll(me.value?.user.role) ? !l.only || me.value?.user.role === "superadmin" : l.to === "/admin/evidence"));
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p v-if="seesAll(me?.user.role)" class="label">Admin</p>
      <h1>{{ title }}</h1>
    </div>
    <nav v-if="links.length > 1" class="subnav" aria-label="Admin">
      <ul>
        <li v-for="l in links" :key="l.to"><NuxtLink :to="l.to" :aria-current="route.path.replace(/\/$/, '') === l.to ? 'page' : undefined">{{ l.label }}</NuxtLink></li>
      </ul>
    </nav>
  </div>
</template>
