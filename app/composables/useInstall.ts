/** Chrome's and Edge's offer to install the hub as an app. Other browsers have it in a menu of their own. */
interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Set while the browser would install it (plugins/push.client.ts). */
export const useInstallPrompt = () => useState<InstallPrompt | null>('install', () => shallowRef(null))

export async function installHub() {
  const install = useInstallPrompt()
  await install.value?.prompt()
  // The browser takes one answer for each offer, and makes another if it still can.
  install.value = null
}

/** On the hub's pages: what makes them an app that can be put on a home screen, with a name and icon of its own. */
export function useHubApp() {
  useHead({
    link: [
      { rel: 'manifest', href: '/hub.webmanifest' },
      { rel: 'apple-touch-icon', href: '/hub-icons/apple-180.png' },
    ],
    meta: [
      { name: 'apple-mobile-web-app-title', content: 'Team Hub' },
      // To the edges of the screen, which the tabs leave room for, and above the keyboard.
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content' },
    ],
  })
}
