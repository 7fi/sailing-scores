import { describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/db', () => ({ query: vi.fn() }))
const { booleanQuery } = await import('./search')

describe('booleanQuery', () => {
  it('requires every word as a prefix match', () => {
    expect(booleanQuery('Jakub Trophy')).toBe('+jakub* +trophy*')
  })
  it('strips boolean operators and punctuation', () => {
    expect(booleanQuery('++*"( @foo -bar')).toBe('+foo* +bar*')
  })
  it('drops stopwords and one-letter words', () => {
    expect(booleanQuery('University of a Place')).toBe('+university* +place*')
  })
  it('returns an empty string for nothing searchable', () => {
    expect(booleanQuery('  the of ')).toBe('')
  })
})
