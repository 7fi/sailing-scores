import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  devtools: { enabled: true },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [tailwindcss()],
  },
  runtimeConfig: {
    // Overridden by NUXT_DB_* env vars at runtime.
    db: {
      host: '127.0.0.1',
      port: 3306,
      user: 'sailing',
      password: 'sailing',
      database: 'sailing_scores',
      // TLS: 'true', 'false', or empty for automatic (on for any host that isn't localhost).
      ssl: '',
    },
    betterAuthSecret: '',
    // Sending email, through Amazon SES (server/utils/email.ts). Without a key, development prints emails to the
    // console, and production sends none and hides what needs it. Links in emails start with BETTER_AUTH_URL.
    email: {
      accessKeyId: '', // NUXT_EMAIL_ACCESS_KEY_ID
      secretAccessKey: '', // NUXT_EMAIL_SECRET_ACCESS_KEY
      region: 'us-east-1', // NUXT_EMAIL_REGION, where the domain is verified in SES
      from: '', // NUXT_EMAIL_FROM, e.g. CrowsNest <notifications@example.com>
      apiUrl: '', // NUXT_EMAIL_API_URL, only to test against a stand-in; empty means SES in that region
      // NUXT_EMAIL_NOTIFICATIONS: 'true', 'false', or empty for automatic (on in production, off in development,
      // which may be connected to the real database and would answer for the real site).
      notifications: '',
    },
    // Notifications on people's devices (server/utils/push.ts). Without both keys the site offers none.
    push: {
      publicKey: '', // NUXT_PUSH_PUBLIC_KEY
      privateKey: '', // NUXT_PUSH_PRIVATE_KEY
    },
    // Decides what "today" and "this weekend" mean on the home page (NUXT_TIMEZONE).
    timezone: 'America/New_York',
    public: {
      siteName: 'CrowsNest',
      // Counting visits (app/composables/useVisits.ts). Without a key nothing is counted and no cookie is set for it.
      posthog: {
        key: '', // NUXT_PUBLIC_POSTHOG_KEY, the project's token, which is public: it can only add to the counts
        host: 'https://us.i.posthog.com', // NUXT_PUBLIC_POSTHOG_HOST
      },
    },
  },
  routeRules: {
    // Old addresses of the account pages.
    '/sign-in': { redirect: '/login' },
    '/sign-up': { redirect: '/register' },
    '/account': { redirect: '/profile' },
    // Public read APIs are cached briefly (stale-while-revalidate) so live regattas stay fresh.
    '/api/**': { cache: { maxAge: 30, swr: true } },
    // With swr, whoever comes first after a quiet spell gets the last answer however old it is, and scores from
    // hours ago would look live. These are worked out again once they're 30 seconds old.
    '/api/regattas/**': { cache: { maxAge: 30, swr: false } },
    '/api/seasons/**': { cache: { maxAge: 30, swr: false } },
    // Never cache auth or anything that depends on who is signed in: the route cache keys on the URL only.
    '/api/auth/**': { cache: false },
    '/api/me': { cache: false },
    '/api/me/**': { cache: false },
    '/api/manage/**': { cache: false },
    // A team's private chat and events.
    '/api/hub/**': { cache: false },
    // What an unsubscribe link is for and whether it has been used.
    '/api/unsubscribe': { cache: false },
    // The cache doesn't look at what's in the message, nor at who sends it.
    '/api/contact': { cache: false },
    // Sets a cookie.
    '/api/visits': { cache: false },
    // The answer depends on the list in the request's body, which the cache doesn't look at.
    '/api/following/**': { cache: false },
    // A profile says whether it's yours; profiles are cheap to read.
    '/api/profiles/**': { cache: false },
  },
  nitro: {
    storage: {
      // The route cache above. Nitro's production default is an unbounded in-memory store that never
      // drops an entry, so every distinct URL ever requested (every regatta, every search string)
      // stays in memory for the life of the process. LRU caps it: least recently used goes first.
      // `ttl` (ms) drops anything over a minute old. Without it, swr answers with the old copy however old it
      // is, so the first visitor in hours saw hours-old scores or rankings until they reloaded.
      cache: { driver: 'lru-cache', max: 2000, maxSize: 64 * 1024 * 1024, ttl: 60_000 },
    },
  },
  // In dev, always serve fresh API responses so schema and query changes show up immediately.
  $development: {
    routeRules: { '/api/**': { cache: false } },
  },
  typescript: {
    strict: true,
  },
})
