/** A plugin rather than app.vue, so the error page (which replaces app.vue) is themed too. */
export default defineNuxtPlugin(() => {
  const { dark } = useTheme()
  useHead({ htmlAttrs: { class: () => (dark.value ? 'dark' : undefined) } })
})
