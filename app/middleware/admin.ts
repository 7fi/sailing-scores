/** Pages with `middleware: 'admin'`: log in first, and only site admins get in. */
export default defineNuxtRouteMiddleware((to) => {
  const me = useMe().value
  if (!me.user) return navigateTo({ path: '/login', query: { next: to.fullPath } })
  if (!me.isAdmin) return abortNavigation(createError({ statusCode: 403, statusMessage: 'Only site admins can open this page.' }))
})
