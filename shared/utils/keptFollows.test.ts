import { describe, expect, it } from 'vitest'
import { KEPT_FOLLOWS_MAX } from '../validation/constants'
import { correctFollows, parseKeptFollows, withFollow } from './keptFollows'

describe('parseKeptFollows', () => {
  it('reads what was written', () => {
    expect(parseKeptFollows('{"sailors":["anna-lee","ben-cho"],"height":361}')).toEqual({ sailors: ['anna-lee', 'ben-cho'], height: 361 })
  })
  it('is nobody when storage is empty or holds something else', () => {
    for (const stored of [null, '', 'null', '[]', '{', '"x"', '{"sailors":"anna"}']) expect(parseKeptFollows(stored)).toEqual({ sailors: [] })
  })
  it('leaves out what the server would refuse', () => {
    const many = Array.from({ length: KEPT_FOLLOWS_MAX + 5 }, (_, i) => `sailor-${i}`)
    expect(parseKeptFollows(JSON.stringify({ sailors: ['a', 'a', '', 7, null, 'x'.repeat(97)] })).sailors).toEqual(['a'])
    expect(parseKeptFollows(JSON.stringify({ sailors: many })).sailors).toHaveLength(KEPT_FOLLOWS_MAX)
  })
})

describe('withFollow', () => {
  it('adds once and takes off', () => {
    expect(withFollow(['a'], 'b', true)).toEqual(['a', 'b'])
    expect(withFollow(['a', 'b'], 'b', true)).toEqual(['a', 'b'])
    expect(withFollow(['a', 'b'], 'a', false)).toEqual(['b'])
    expect(withFollow([], 'a', false)).toEqual([])
  })
  it('says when the list is full, and still lets people off it', () => {
    const full = Array.from({ length: KEPT_FOLLOWS_MAX }, (_, i) => `sailor-${i}`)
    expect(withFollow(full, 'one-more', true)).toBeNull()
    expect(withFollow(full, 'sailor-3', true)).toBe(full)
    expect(withFollow(full, 'sailor-3', false)).toHaveLength(KEPT_FOLLOWS_MAX - 1)
  })
})

describe('correctFollows', () => {
  it('moves a merged sailor to the one kept, without listing them twice', () => {
    expect(correctFollows(['anna-lee-2', 'ben-cho', 'anna-lee'], { 'anna-lee-2': 'anna-lee', 'ben-cho': 'ben-cho', 'anna-lee': 'anna-lee' })).toEqual(['anna-lee', 'ben-cho'])
  })
  it('drops slugs nobody has, and keeps ones followed since the question was asked', () => {
    expect(correctFollows(['gone', 'ben-cho', 'new'], { gone: null, 'ben-cho': 'ben-cho' })).toEqual(['ben-cho', 'new'])
  })
})
