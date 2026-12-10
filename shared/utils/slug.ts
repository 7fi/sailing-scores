/** "St. Mary's College" -> "st-marys-college" */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Returns a slug factory that appends -2, -3, … to repeats. */
export function uniqueSlugger() {
  const seen = new Map<string, number>()
  return (text: string) => {
    const base = slugify(text)
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return n === 1 ? base : `${base}-${n}`
  }
}

/** Next free entry name for a team: "Huskies", then "Huskies 2", "Huskies 3", … */
export function nextEntryName(nickname: string, taken: string[]): string {
  const used = new Set(taken)
  if (!used.has(nickname)) return nickname
  for (let n = 2; ; n++) if (!used.has(`${nickname} ${n}`)) return `${nickname} ${n}`
}

/** `base`, or `base-2`, `base-3`, … whichever isn't taken. */
export function nextSlug(base: string, taken: string[]): string {
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`
}
