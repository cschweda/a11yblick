<script setup lang="ts">
import type { Rebuild } from "@a11yblick/db";

// A rebuild that ended without a scan: what it means for the site, and a
// ticket for the help desk that can be pasted as it is.
const props = defineProps<{ site: { name: string; baseUrl: string }; rebuild: Rebuild }>();
const help = useHelp();
const tz = useTimeZone();
const ticket = computed(() => rebuildTicket(props.site, props.rebuild, tz.value));
const said = ref("");
const box = ref<HTMLTextAreaElement | null>(null);
async function copy() {
  try {
    await navigator.clipboard.writeText(ticket.value);
    said.value = "Copied.";
  } catch {
    box.value?.select();
    said.value = "The browser did not allow it. The message is selected: copy it from the keyboard.";
  }
}
</script>

<template>
  <div class="notice small stack" style="--gap: 0.6rem">
    <p style="margin: 0"><strong>{{ rebuild.site === "rebuilt" ? "The site was rebuilt, but not scanned." : rebuild.site === "unchanged" ? "The rebuild failed." : "The rebuild could not be confirmed." }}</strong> <AppTime :at="rebuild.endedAt ?? rebuild.askedAt" format="short" />. {{ rebuild.why }}</p>
    <p style="margin: 0">{{ siteAfter(rebuild.site) }}</p>
    <p style="margin: 0"><strong>Someone needs to file a ticket{{ help ? ` with ${help}` : " with whoever looks after this site" }}.</strong> Copy this message and paste it into the ticket.</p>
    <div class="field">
      <label for="rebuild-ticket">Message for the ticket</label>
      <textarea id="rebuild-ticket" ref="box" class="inp full" rows="16" readonly :value="ticket" />
    </div>
    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem">
      <UButton type="button" color="neutral" variant="outline" @click="copy">Copy the message</UButton>
      <span role="status">{{ said }}</span>
    </div>
  </div>
</template>
