/**
 * The push services of the browsers there are. The address to send to comes from the browser, so without this list
 * anyone with an account could have the server send requests to any address they like, its own network included.
 */
const SERVICES = [
  /^(fcm|android)\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet, Opera, Brave
  /^jmt17\.google\.com$/, // Chrome's early versions
  /^([\w-]+\.)*push\.services\.mozilla\.com$/, // Firefox
  /^([\w-]+\.)*push\.apple\.com$/, // Safari, and everything on iPhones
  /^([\w-]+\.)*notify\.windows\.com$/, // Edge on Windows
]

export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false
  const url = new URL(endpoint)
  return url.protocol === 'https:' && !url.port && !url.username && SERVICES.some((s) => s.test(url.hostname))
}
