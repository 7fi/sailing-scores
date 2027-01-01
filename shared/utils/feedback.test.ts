import { describe, expect, it } from 'vitest'
import { feedbackInput } from '../validation/schemas'
import { pageBefore } from './feedback'

describe('the page someone came from', () => {
  const before = (address: unknown) => pageBefore(address, 'https://scores.example.com')
  it('is one of ours, with what was picked on it', () => {
    expect(before('/rankings/teams?view=graph&years=4')).toBe('/rankings/teams?view=graph&years=4')
    expect(before('https://scores.example.com/f26/fall-open#top')).toBe('/f26/fall-open')
  })
  it('is never another site, nor the contact page itself', () => {
    for (const address of ['https://example.org/a', '//example.org/a', 'javascript:alert(1)', '/contact', '/contact?x=1', '', null, undefined, 3]) expect(before(address)).toBeNull()
  })
  it('leaves out the key from a link in an email', () => {
    expect(before('/reset-password?token=secret')).toBe('/reset-password')
    expect(before('/unsubscribe?token=secret&all=1')).toBe('/unsubscribe?all=1')
  })
  it('is left out when it is too long to keep', () => {
    expect(before(`/search?criteria=${'a'.repeat(600)}`)).toBeNull()
  })
})

describe('a message from the contact page', () => {
  const parse = (over: object) => feedbackInput.safeParse({ kind: 'bug', message: 'The chart is empty', email: '', page: null, website: '', ...over })
  it('needs no address, and takes a real one', () => {
    expect(parse({}).data).toMatchObject({ email: null, page: null })
    expect(parse({ email: ' ann@example.com ' }).data?.email).toBe('ann@example.com')
    expect(parse({ email: 'ann' }).success).toBe(false)
  })
  it('needs something written', () => {
    expect(parse({ message: '  \n ' }).success).toBe(false)
    expect(parse({ message: 'a'.repeat(4001) }).success).toBe(false)
    expect(parse({ kind: 'spam' }).success).toBe(false)
  })
  it('only links to this site', () => {
    expect(parse({ page: '/f26/fall-open?division=A' }).success).toBe(true)
    for (const page of ['https://example.org', '//example.org', '/\\example.org', 'javascript:alert(1)', '/a b', `/${'a'.repeat(500)}`]) expect(parse({ page }).success).toBe(false)
  })
})
