/** Chrome's and Edge's offer to install the hub as an app. Other browsers have it in a menu of their own. */
interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Set while the browser would install it (plugins/push.client.ts). */
export const useInstallPrompt = () => useState<InstallPrompt | null>('install', () => shallowRef(null))

/** On the hub's pages: what makes them an app that can be put on a home screen, with a name and icon of its own. */
export function useHubApp() {
  useHead({
    link: [
      { rel: 'manifest', href: '/hub.webmanifest' },
      { rel: 'apple-touch-icon', href: '/hub-icons/apple-180.png' },
    ],
    meta: [{ name: 'apple-mobile-web-app-title', content: 'Team Hub' }],
  })
}
