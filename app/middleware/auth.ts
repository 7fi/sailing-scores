/** Pages with `middleware: 'auth'` send signed-out visitors to log in, then back. */
export default defineNuxtRouteMiddleware((to) => {
  if (!useMe().value.user) return navigateTo({ path: '/login', query: { next: to.fullPath } })
})
