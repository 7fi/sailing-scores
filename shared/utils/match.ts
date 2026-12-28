/** One choice in a type-to-search picker. */
export interface PickItem<K extends string | number = string | number> {
  value: K
  label: string
  /** Shown faintly beside the label and searched too (a venue's city, a team's conference). */
  detail?: string | null
  /** Extra text to match that isn't shown, such as a slug. */
  keywords?: string
  /** Other names it goes by, such as "URI" for Rhode Island. Not shown. */
  aliases?: string[]
  /** Team slug, to show its burgee. */
  burgee?: string
}

const SMALL_WORDS = new Set(['of', 'the', 'at', 'and', 'in'])

/** Lowercase, without accents or punctuation, so "St. Mary's" matches "st marys". */
export function normalizeForMatch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** First letters of the words, skipping small ones: "university of central florida" → "ucf". */
function initials(normalized: string): string {
  return normalized
    .split(' ')
    .filter((w) => w && !SMALL_WORDS.has(w))
    .map((w) => w[0])
    .join('')
}

/**
 * Items matching every word of `query`, best first: the query is another name for it, the label starts
 * with the query, then a label word, the initials or another name start with it, then any word starts with
 * it, then it appears anywhere (not with `wholeWords`). Ties keep the items' order. An empty query returns
 * the items unchanged.
 */
export function rankMatches<T extends Pick<PickItem, 'label' | 'detail' | 'keywords' | 'aliases'>>(
  items: T[],
  query: string,
  { wholeWords = false } = {},
): T[] {
  const q = normalizeForMatch(query)
  if (!q) return items
  const words = q.split(' ')
  const scored: { item: T; score: number; i: number }[] = []
  items.forEach((item, i) => {
    const label = normalizeForMatch(item.label)
    const keywords = normalizeForMatch(item.keywords ?? '')
    const hay = ` ${label} ${normalizeForMatch(item.detail ?? '')} ${keywords} `
    const acronyms = [initials(label), initials(keywords)]
    const acronym = words.length === 1 && acronyms.some((a) => a.length > 1 && a.startsWith(q))
    const aliases = (item.aliases ?? []).map(normalizeForMatch)
    const alias = q.length > 1 && aliases.some((a) => a.startsWith(q))
    if (!acronym && !alias && !words.every((w) => hay.includes(w))) return
    let score = 3
    if (label === q || aliases.includes(q)) score = -1
    else if (label.startsWith(q)) score = 0
    else if (` ${label}`.includes(` ${q}`) || acronym || alias) score = 1
    else if (words.every((w) => hay.includes(` ${w}`))) score = 2
    else if (wholeWords) return
    scored.push({ item, score, i })
  })
  return scored.sort((a, b) => a.score - b.score || a.i - b.i).map((s) => s.item)
}
