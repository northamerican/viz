<script setup lang="ts">
// The sticky title bar of a library panel: optional back button, title over
// an optional description, and trailing actions.
const props = defineProps<{
  title?: string;
  description?: string;
  back?: boolean;
}>();
const emit = defineEmits<{ back: [] }>();
</script>

<template>
  <header
    class="panel-header sticky top-0 z-10 -mx-2 mb-1 flex min-h-16 items-center gap-2 border-b border-default px-4 py-2.5"
  >
    <UButton
      v-if="props.back"
      icon="i-lucide-arrow-left"
      color="neutral"
      variant="ghost"
      aria-label="Back"
      class="-ml-2"
      @click="emit('back')"
    />
    <div class="min-w-0 flex-1">
      <h2 class="truncate text-base font-semibold">
        <slot name="title">{{ props.title }}</slot>
      </h2>
      <p
        v-if="props.description || $slots.description"
        class="truncate text-xs text-muted"
      >
        <slot name="description">{{ props.description }}</slot>
      </p>
    </div>
    <slot name="trailing" />
  </header>
</template>

<style scoped>
.panel-header {
  background: var(--panel-bg, var(--ui-bg));
}
</style>
