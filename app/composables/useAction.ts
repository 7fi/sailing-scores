/** Messages from an /api/me or /api/manage error (see server/utils/http.ts), or a generic one. */
export function apiErrors(e: unknown): string[] {
  const data = (e as { data?: { data?: { errors?: unknown }; message?: unknown } } | null)?.data
  const errors = data?.data?.errors
  if (Array.isArray(errors) && errors.length) return errors.map(String)
  if (typeof data?.message === 'string' && data.message) return [data.message]
  return ['Something went wrong. Try again.']
}

/**
 * Pending state and error messages for a form or button. `run` resolves true on success;
 * on failure the messages land in `errors`.
 */
export function useAction() {
  const pending = ref(false)
  const errors = ref<string[]>([])
  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    pending.value = true
    errors.value = []
    try {
      await fn()
      return true
    } catch (e) {
      errors.value = apiErrors(e)
      return false
    } finally {
      pending.value = false
    }
  }
  return { pending, errors, run }
}
