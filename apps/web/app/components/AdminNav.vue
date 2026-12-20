<script setup lang="ts">
const props = defineProps<{ title: string }>();
const route = useRoute();
useHead({ title: `${props.title} · Admin · a11yblick` });
const links = [
  { to: "/admin", label: "People" },
  { to: "/admin/audit", label: "Audit log" },
  { to: "/admin/evidence", label: "Answers for auditors" },
  { to: "/admin/public", label: "Public summary" },
  { to: "/admin/system", label: "System" },
];
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">Admin</p>
      <h1>{{ title }}</h1>
    </div>
    <nav class="subnav" aria-label="Admin">
      <ul>
        <li v-for="l in links" :key="l.to"><NuxtLink :to="l.to" :aria-current="route.path.replace(/\/$/, '') === l.to ? 'page' : undefined">{{ l.label }}</NuxtLink></li>
      </ul>
    </nav>
  </div>
</template>
