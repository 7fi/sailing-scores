/** Pages with `middleware: 'auth'` send signed-out visitors to sign in, then back. */
export default defineNuxtRouteMiddleware((to) => {
  if (!useMe().value.user) return navigateTo({ path: '/sign-in', query: { next: to.fullPath } })
})
