<script setup lang="ts">
// The six digits of an authenticator app, in six large boxes. It is one field
// with the boxes drawn behind it, not six: a screen reader hears one field
// with one name, a code can be pasted, and a phone can fill it in.
const code = defineModel<string>({ required: true });
// While a code is being checked nothing more can be typed.
const props = defineProps<{ id: string; describedby?: string; busy?: boolean }>();
// The sixth digit is in: the form sends the code by itself, and its hint says so beforehand (WCAG 3.2.2).
const emit = defineEmits<{ full: [] }>();
const SIZE = 6;
const field = ref<HTMLInputElement | null>(null);
const focused = ref(false);
// The box the next digit goes in.
const at = computed(() => Math.min(code.value.length, SIZE - 1));

function typed(event: Event) {
  const input = event.target as HTMLInputElement;
  const digits = input.value.replace(/\D/g, "").slice(0, SIZE);
  // Written back by hand: when nothing but the refused character changed, Vue has nothing to redraw.
  input.value = digits;
  if (digits === code.value) return;
  code.value = digits;
  if (digits.length === SIZE && !props.busy) emit("full");
}
/** Digits are added and taken away at the end alone: the place in between cannot be seen. */
const toEnd = () => field.value?.setSelectionRange(code.value.length, code.value.length);
function focus() {
  field.value?.focus();
  toEnd();
}
defineExpose({ focus });
</script>

<template>
  <div class="codeboxes">
    <input :id="id" ref="field" :value="code" type="text" inputmode="numeric" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" required :readonly="busy" pattern="[0-9]{6}" :aria-describedby="describedby" @input="typed" @focus="((focused = true), toEnd())" @blur="focused = false" @click="toEnd" @keydown.left.prevent @keydown.up.prevent @keydown.home.prevent />
    <span v-for="n in SIZE" :key="n" class="codebox" :class="{ 'codebox-next': focused && n - 1 === at }" aria-hidden="true">{{ code[n - 1] ?? "" }}</span>
  </div>
</template>
