export const cleanName = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Split "Mary Kate Smith" into first "Mary Kate", last "Smith". */
export function splitName(full: string): { first: string; last: string } {
  const parts = cleanName(full).split(' ')
  if (parts.length === 1) return { first: parts[0]!, last: '' }
  // Keep suffixes with the last name: "John Smith Jr." -> last "Smith Jr."
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv)$/i.test(parts.at(-1)!) && parts.length > 2 ? 2 : 1
  return { first: parts.slice(0, -suffix).join(' '), last: parts.slice(-suffix).join(' ') }
}
