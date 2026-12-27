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
    // Decides what "today" and "this weekend" mean on the home page (NUXT_TIMEZONE).
    timezone: 'America/New_York',
    public: {
      siteName: 'Sailing Scores',
    },
  },
  routeRules: {
    // Old addresses of the account pages.
    '/sign-in': { redirect: '/login' },
    '/sign-up': { redirect: '/register' },
    '/account': { redirect: '/profile' },
    // Public read APIs are cached briefly (stale-while-revalidate) so live regattas stay fresh.
    '/api/**': { cache: { maxAge: 30, swr: true } },
    // Never cache auth or anything that depends on who is signed in: the route cache keys on the URL only.
    '/api/auth/**': { cache: false },
    '/api/me': { cache: false },
    '/api/me/**': { cache: false },
    '/api/manage/**': { cache: false },
    // A team's private chat and events.
    '/api/hub/**': { cache: false },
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
