<template>
  <div class="flex min-h-screen flex-col">
    <AppHeader />
    <main class="mx-auto w-full max-w-7xl flex-1 px-3 py-3">
      <slot />
    </main>
    <AppFooter />
    <PrivacyNotice />
  </div>
</template>
