import { expect, it } from 'vitest'
import { notificationChoices } from './notifications'

it('leaves results off, and what needs an answer on, until someone chooses', () => {
  expect(notificationChoices([])).toEqual({
    on: true,
    kinds: { my_results: false, followed_results: false, practices: true, rosters: true, claims: true },
  })
})

it('goes by what they chose, whatever a kind is at first', () => {
  const { kinds } = notificationChoices([{ kind: 'my_results', on: true }, { kind: 'practices', on: false }, { kind: 'claims', on: true }])
  expect(kinds).toEqual({ my_results: true, followed_results: false, practices: false, rosters: true, claims: true })
})

it('remembers each switch while everything is off', () => {
  expect(notificationChoices([{ kind: 'all', on: false }, { kind: 'my_results', on: true }])).toMatchObject({ on: false, kinds: { my_results: true, practices: true } })
})
