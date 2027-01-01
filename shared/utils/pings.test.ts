import { describe, expect, it } from 'vitest'
import { findPings, messageParts, noPings, pingBeingWritten, pings, suggestPings } from './pings'

const casey = { userId: 'c', name: 'Casey Marlowe' }
const riley = { userId: 'r', name: 'Riley Ashcombe' }
const ann = { userId: 'a', name: 'Ann Lee' }
const annMarie = { userId: 'am', name: 'Ann-Marie Roy' }
const team = [casey, riley, ann, annMarie]
const who = (text: string, people = team) => findPings(text, people).people.map((p) => p.userId)

describe('who a message pings', () => {
  it('finds full names, however they are written', () => {
    expect(findPings('@Casey Marlowe and @riley ashcombe, van at 7', team)).toEqual({
      everyone: false,
      people: [{ userId: 'c', name: 'Casey Marlowe' }, { userId: 'r', name: 'riley ashcombe' }],
    })
  })
  it('takes a first name if only one of them has it', () => {
    expect(who('ok @Casey?')).toEqual(['c'])
    expect(who("@casey's boat")).toEqual(['c'])
    expect(who('@Casey', [casey, { userId: 'c2', name: 'Casey Quill' }])).toEqual([])
    expect(who('@Casey Quill', [casey, { userId: 'c2', name: 'Casey Quill' }])).toEqual(['c2'])
  })
  it('pings both of two people with the same name, and nobody twice', () => {
    expect(who('@Ann Lee', [ann, { userId: 'a2', name: 'Ann Lee' }])).toEqual(['a', 'a2'])
    expect(who('@Casey @Casey Marlowe')).toEqual(['c'])
  })
  it('goes by whole names', () => {
    expect(who('@Anna')).toEqual([])
    expect(who('@Ann-Marie')).toEqual(['am'])
    expect(who('@Ann')).toEqual(['a'])
    expect(who('@Jose', [{ userId: 'j', name: 'José Ruiz' }])).toEqual(['j'])
  })
  it('leaves alone what only looks like one', () => {
    for (const text of ['mail casey@everyone.com', 'see https://x.org/@Casey', '@ Casey', 'Casey', '@nobody', '@@Casey', '@']) expect(findPings(text, team), text).toEqual(noPings())
  })
  it('knows @everyone', () => {
    expect(findPings('@everyone practice moved', team)).toEqual({ everyone: true, people: [] })
    expect(findPings('@Everyone!', []).everyone).toBe(true)
    expect(findPings('@everyones', team).everyone).toBe(false)
  })
  it('says whether someone is one of them', () => {
    expect(pings(findPings('@Casey', team), 'c')).toBe(true)
    expect(pings(findPings('@Casey', team), 'r')).toBe(false)
    expect(pings(findPings('@everyone', team), 'r')).toBe(true)
  })
})

describe('a message with pings in it', () => {
  it('has them apart, the reader’s own marked', () => {
    const text = '@Casey Marlowe, ask @Riley: https://x.org/@Riley'
    expect(messageParts(text, findPings(text, team), 'c')).toEqual([
      { text: '@Casey Marlowe', ping: 'me' },
      { text: ', ask ' },
      { text: '@Riley', ping: 'other' },
      { text: ': ' },
      { text: 'https://x.org/@Riley', href: 'https://x.org/@Riley' },
    ])
  })
  it('still has them once someone has another name, and everyone’s are the reader’s', () => {
    expect(messageParts('hi @everyone', { everyone: true, people: [] }, 'z')).toEqual([{ text: 'hi ' }, { text: '@everyone', ping: 'me' }])
    expect(messageParts('@Old (Name) hi', { everyone: false, people: [{ userId: 'x', name: 'Old (Name)' }] }, 'z')[0]).toEqual({ text: '@Old (Name)', ping: 'other' })
  })
  it('is only text when it pings nobody', () => {
    expect(messageParts('@everyone', noPings(), 'c')).toEqual([{ text: '@everyone' }])
  })
})

describe('writing one', () => {
  it('starts at the @', () => {
    expect(pingBeingWritten('hi @')).toBe('')
    expect(pingBeingWritten('hi @Cas')).toBe('Cas')
    expect(pingBeingWritten('@Casey Mar')).toBe('Casey Mar')
    for (const text of ['hi', 'a@b', '@Casey, ', '@Casey\n', 'hi @Casey 7']) expect(pingBeingWritten(text), text).toBe(null)
  })
  it('suggests whoever it could be', () => {
    expect(suggestPings('', [casey, ann])).toEqual(['everyone', casey, ann])
    expect(suggestPings('a', team)).toEqual([ann, annMarie, riley])
    expect(suggestPings('casey m', team)).toEqual([casey])
    expect(suggestPings('ev', team)).toEqual(['everyone'])
  })
  it('stops once the name is there', () => {
    expect(suggestPings('Casey Marlowe', team)).toEqual([casey])
    expect(suggestPings('Casey Marlowe ', team)).toEqual([])
    expect(suggestPings('casey marlowe is', team)).toEqual([])
  })
})
