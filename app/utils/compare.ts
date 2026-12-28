/** Each of two compared sailors' color, in every chart and table about them. */
export const compareColors = { a: 'var(--compare-a)', b: 'var(--compare-b)' } as const

/** What someone was in the boat, and in which division: "A skipper", "B and C crew", "Skipper and crew". */
export function compareBoat(boat: { roles: string[]; divisions: string[] }, singlehanded: boolean): string {
  if (singlehanded) return ''
  const text = [boat.divisions.join(' and '), boat.roles.join(' and ')].filter(Boolean).join(' ')
  return text[0]!.toUpperCase() + text.slice(1)
}
