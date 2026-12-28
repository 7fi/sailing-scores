import { expect, it } from 'vitest'
import { sharedDomain } from './emailDomain'

it('counts who else has an address at the same school', () => {
  expect(sharedDomain('ann@Northeastern.edu', ['bo@northeastern.edu', 'cy@gmail.com', 'di@mail.northeastern.edu'])).toEqual({ name: 'northeastern.edu', others: 1 })
})
it('says nothing about services anyone can use', () => {
  expect(sharedDomain('ann@gmail.com', ['bo@gmail.com'])).toBeNull()
})
