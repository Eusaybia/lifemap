import { expect, it } from 'vitest'
import { detectPeople } from './detectPeople'

const one = { id: 'a', first: 'Robin', name: 'Robin Lake', aliases: ['Rob'], related: false }
const two = { ...one, id: 'b', name: 'Robin Fox', related: true }
it('matches whole capitalised names and aliases, longest first', () => {
  expect(detectPeople('Robin Lake, Rob!', [one, two])).toEqual([
    { from: 0, to: 10, name: one.name }, { from: 12, to: 15, name: two.name },
  ])
  expect(detectPeople('robin Robins %Robin #Robin Unknown', [one])).toEqual([])
})
it('prefers exact names, then earlier mentions, then relationships and leaves ties plain', () => {
  expect(detectPeople('Robin', [one, two], new Set([one.name]))[0].name).toBe(one.name)
  expect(detectPeople('Robin', [one, two])[0].name).toBe(two.name)
  expect(detectPeople('Robin', [one, { ...two, related: false }])).toEqual([])
  expect(detectPeople('Robin', [two, { ...one, name: 'Robin' }])[0].name).toBe('Robin')
})
