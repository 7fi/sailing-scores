<template>
  <div class="flex min-h-screen flex-col">
    <AppHeader />
    <!-- Full-width content above the page, such as the home page's hero. -->
    <slot name="hero" />
    <main class="mx-auto w-full max-w-7xl flex-1 px-3 py-3">
      <slot />
    </main>
    <AppFooter />
    <PrivacyNotice />
  </div>
</template>
