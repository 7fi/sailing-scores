import { expect, it } from 'vitest'
import { notificationInput } from '../validation/schemas'
import { notificationChoices } from './notifications'

it('starts with what asks something of someone, and leaves results until they ask for them', () => {
  expect(notificationChoices([], false)).toEqual({
    email: { on: true, kinds: { my_results: false, followed_results: false, practices: true, rosters: true, claims: true, feedback: true } },
    push: { on: true, kinds: { pings: true, messages: true, practices: true, changes: true, rosters: true, claims: true, feedback: true, my_results: false, followed_results: false } },
  })
})

it('keeps what someone chose, for email and for their devices apart', () => {
  const { email, push } = notificationChoices(
    [{ via: 'email', kind: 'my_results', on: true }, { via: 'email', kind: 'practices', on: false }, { via: 'push', kind: 'messages', on: false }, { via: 'push', kind: 'claims', on: false }],
    false,
  )
  expect(email.kinds).toEqual({ my_results: true, followed_results: false, practices: false, rosters: true, claims: true, feedback: true })
  expect(push.kinds).toMatchObject({ messages: false, pings: true, practices: true, claims: false, my_results: false })
})

it("doesn't email what a device already tells them", () => {
  expect(notificationChoices([], true).email.kinds).toMatchObject({ practices: false, rosters: false, claims: false })
  // Unless they asked for both.
  expect(notificationChoices([{ via: 'email', kind: 'practices', on: true }], true).email.kinds).toMatchObject({ practices: true, rosters: false })
  // What the device doesn't say is still emailed.
  expect(notificationChoices([{ via: 'push', kind: 'practices', on: false }], true).email.kinds).toMatchObject({ practices: true, rosters: false })
  expect(notificationChoices([{ via: 'push', kind: 'all', on: false }], true).email.kinds).toMatchObject({ practices: true, rosters: true, claims: true })
})

it('remembers the kinds under the switch over all of them, which is for one of the two', () => {
  const { email, push } = notificationChoices([{ via: 'email', kind: 'all', on: false }, { via: 'email', kind: 'my_results', on: true }], false)
  expect(email).toMatchObject({ on: false, kinds: { my_results: true, practices: true } })
  expect(push.on).toBe(true)
})

it('only takes kinds that can go that way', () => {
  expect(notificationInput.safeParse({ via: 'push', kind: 'pings', on: false }).success).toBe(true)
  expect(notificationInput.safeParse({ via: 'email', kind: 'pings', on: true }).success).toBe(false)
  expect(notificationInput.safeParse({ kind: 'practices', on: true }).success).toBe(false)
})
