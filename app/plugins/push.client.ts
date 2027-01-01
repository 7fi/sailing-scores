/** Keeps this device's notifications going, opens what they lead to, and remembers the browser's offer to install the hub. */
export default defineNuxtPlugin((nuxtApp) => {
  const me = useMe()
  const install = useInstallPrompt()
  const { keep } = usePush()

  // It can come before the page is up, which has to start out the way the server drew it.
  let up = false
  let offered: typeof install.value = null
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    offered = e as NonNullable<typeof offered>
    if (up) install.value = offered
  })
  window.addEventListener('appinstalled', () => (install.value = null))

  // From public/hub-sw.js, when a notification is tapped and this window can go where it leads.
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent<{ open?: string }>) => {
    if (e.data?.open?.startsWith('/')) nuxtApp.runWithContext(() => navigateTo(e.data.open))
  })

  nuxtApp.hooks.hookOnce('app:suspense:resolve', () => {
    up = true
    install.value = offered
    watch(() => me.value.user?.id, () => keep().catch((err) => console.error('Could not check notifications:', err)), { immediate: true })
  })
})
