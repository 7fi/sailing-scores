/**
 * Whether the screen is as narrow as where the hub turns into an app (Tailwind's `md`). Undefined until the page is up, as
 * the server can't know. For what a hidden copy of would do harm, such as marking a chat read; anything else uses classes.
 */
export function usePhone() {
  const phone = ref<boolean>()
  let query: MediaQueryList | undefined
  const look = () => (phone.value = query!.matches)
  onMounted(() => {
    query = matchMedia('(width < 48rem)')
    look()
    query.addEventListener('change', look)
  })
  onBeforeUnmount(() => query?.removeEventListener('change', look))
  return phone
}

/**
 * The part of the screen the keyboard leaves free, as style for something that fills it. Android makes the page smaller
 * for its keyboard; iPhones leave it as it is and push it up, so that the top is out of sight.
 */
export function useAboveKeyboard() {
  const style = ref<Record<string, string>>({})
  function fit() {
    const seen = window.visualViewport
    // Someone zoomed in, which is not about the keyboard.
    if (!seen || seen.scale > 1.01) return (style.value = {})
    const keyboard = window.innerHeight - seen.height > 100
    style.value = {
      '--seen-height': `${seen.height}px`,
      '--seen-top': `${seen.offsetTop}px`,
      ...(keyboard ? { '--seen-bottom': '0px' } : {}),
    }
  }
  onMounted(() => {
    fit()
    window.visualViewport?.addEventListener('resize', fit)
    window.visualViewport?.addEventListener('scroll', fit)
  })
  onBeforeUnmount(() => {
    window.visualViewport?.removeEventListener('resize', fit)
    window.visualViewport?.removeEventListener('scroll', fit)
  })
  return style
}
