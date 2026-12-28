/**
 * Where a small card goes beside what opened it, in screen coordinates: under it, or above it near the bottom
 * of the screen, and never past the screen's edges.
 */
export function placeCard(anchor: HTMLElement, card: HTMLElement) {
  const gap = 4
  const margin = 8
  const a = anchor.getBoundingClientRect()
  const c = card.getBoundingClientRect()
  // The page's own width: innerWidth counts the scrollbar.
  const width = document.documentElement.clientWidth
  const left = Math.max(Math.min(a.left + a.width / 2 - c.width / 2, width - c.width - margin), margin)
  const below = a.bottom + gap
  const above = a.top - gap - c.height
  return { left, top: below + c.height > window.innerHeight - margin && above > margin ? above : below }
}
