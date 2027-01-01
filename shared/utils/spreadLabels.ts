/**
 * Where to put labels so that none overlap: in the same order, at least `gap` apart and between `top` and `bottom`.
 * Those that would overlap are spread out around the middle of where they'd like to be (their `target`s).
 */
export function spreadLabels<T extends { target: number }>(items: T[], gap: number, top: number, bottom: number): (T & { at: number })[] {
  const groups: { from: number; items: T[] }[] = []
  /** Where a group's first label goes for the others to be as near to their targets as they can. */
  const place = (group: T[]) => {
    const middle = group.reduce((sum, it, i) => sum + it.target - i * gap, 0) / group.length
    return Math.max(top, Math.min(middle, bottom - (group.length - 1) * gap))
  }
  for (const it of items) {
    let group = { from: place([it]), items: [it] }
    for (let above = groups.at(-1); above && above.from + above.items.length * gap > group.from; above = groups.at(-1)) {
      groups.pop()
      const both = [...above.items, ...group.items]
      group = { from: place(both), items: both }
    }
    groups.push(group)
  }
  return groups.flatMap((g) => g.items.map((it, i) => ({ ...it, at: Math.round((g.from + i * gap) * 10) / 10 })))
}
