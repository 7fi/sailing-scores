import { expect, it } from 'vitest'
import { hubListeners, listenToHub, sendToHub } from './hubStream'

const open = (teamId: number, userId: string) => {
  const got: string[] = []
  return { got, stop: listenToHub(teamId, { userId, send: (e) => got.push(e.type) }) }
}

it('sends only within the team, and only to the people named', () => {
  const [ann, ben, other] = [open(1, 'ann'), open(1, 'ben'), open(2, 'cam')]
  sendToHub(1, { type: 'events' })
  sendToHub(1, { type: 'channels' }, ['ben'])
  sendToHub(1, { type: 'channels' }, [])
  expect([ann.got, ben.got, other.got]).toEqual([['events'], ['events', 'channels'], []])
  for (const l of [ann, ben, other]) l.stop()
})

it('reaches every tab a person has open, and forgets the ones that close', () => {
  const [one, two] = [open(1, 'ann'), open(1, 'ann')]
  expect(hubListeners(1)).toEqual(['ann'])
  one.stop()
  sendToHub(1, { type: 'events' })
  expect([one.got, two.got]).toEqual([[], ['events']])
  two.stop()
  expect(hubListeners(1)).toEqual([])
})
