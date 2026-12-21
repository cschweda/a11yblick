<template>
    <!-- Every navigation waits for its data; this says that something is happening while it does. -->
    <NuxtLoadingIndicator color="var(--line)" :height="4" :throttle="120" />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
</template>
