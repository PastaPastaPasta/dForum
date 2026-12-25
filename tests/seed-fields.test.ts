import { describe, expect, it } from 'vitest'
import { planSeedUpdate, setFields } from '../scripts/lib/seed-fields.mjs'

const onChain = {
  $id: 'doc', $revision: 3, key: 'main', name: 'Dash Forum', announcement: 'Hello', tagline: null,
}

describe('planSeedUpdate', () => {
  it('unsets a field the seed sets to null', () => {
    const plan = planSeedUpdate(onChain, { key: 'main', name: 'Dash Forum', announcement: null })
    expect(plan).toEqual({ changed: true, properties: { key: 'main', name: 'Dash Forum' }, unmentioned: [] })
  })

  it('needs no write when a null field is already unset', () => {
    const props = { key: 'main', name: 'Dash Forum', announcement: 'Hello', tagline: null, rules: null }
    expect(planSeedUpdate(onChain, props).changed).toBe(false)
  })

  it('keeps and reports on-chain fields the seed does not mention', () => {
    const plan = planSeedUpdate(onChain, { key: 'main', name: 'Renamed', announcement: undefined })
    expect(plan.changed).toBe(true)
    expect(plan.properties).toEqual({ key: 'main', name: 'Renamed', announcement: 'Hello' })
    expect(plan.unmentioned).toEqual(['announcement'])
  })

  it('reports unmentioned fields even when nothing needs writing', () => {
    const plan = planSeedUpdate(onChain, { key: 'main', name: 'Dash Forum' })
    expect(plan.changed).toBe(false)
    expect(plan.unmentioned).toEqual(['announcement'])
  })

  it('keeps archived, archiveTrustUntil and origId without reporting them', () => {
    const managed = { archived: true, archiveTrustUntil: 1700000000000, origId: 7 }
    const plan = planSeedUpdate({ ...onChain, ...managed }, { key: 'main', name: 'Renamed', announcement: 'Hello' })
    expect(plan.properties).toMatchObject(managed)
    expect(plan.unmentioned).toEqual([])
  })

  it('writes an empty string rather than unsetting it', () => {
    const plan = planSeedUpdate(onChain, { key: 'main', name: 'Dash Forum', announcement: '' })
    expect(plan.changed).toBe(true)
    expect(plan.properties.announcement).toBe('')
  })
})

describe('setFields', () => {
  it('drops null and undefined but keeps other falsy values', () => {
    expect(setFields({ a: null, b: undefined, c: '', d: 0, e: false })).toEqual({ c: '', d: 0, e: false })
  })
})
