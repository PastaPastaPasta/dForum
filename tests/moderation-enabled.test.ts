import { beforeEach, describe, expect, it, vi } from 'vitest'

const roster: { value: unknown } = { value: null }
vi.mock('@/lib/services/evo-sdk-service', () => ({ getSdk: async () => ({}) }))
vi.mock('@/lib/services/moderation-service', () => ({ getRoster: async () => roster.value }))
vi.mock('@/lib/constants', () => ({ CONTRACT_ID: 'C', CONTRACT_MODE: 'team' }))

describe('moderationEnabled', () => {
  beforeEach(() => { roster.value = null })
  it('is on for a team contract read as team', async () => {
    roster.value = { mode: 'team', configured: true, ownerId: 'o', appointed: [] }
    const { moderationEnabled } = await import('@/lib/live/platform')
    await expect(moderationEnabled()).resolves.toBe(true)
  })
  it('fails when a contract registered with moderation reads as unmoderated', async () => {
    roster.value = { mode: null, configured: false, ownerId: 'o', appointed: [] }
    const { moderationEnabled } = await import('@/lib/live/platform')
    await expect(moderationEnabled()).rejects.toThrow(/registered as team/)
  })
  it('fails on an unrecognised moderation config', async () => {
    roster.value = { mode: null, configured: true, ownerId: 'o', appointed: [] }
    const { moderationEnabled } = await import('@/lib/live/platform')
    await expect(moderationEnabled()).rejects.toThrow(/unrecognised/)
  })
  it('fails when the contract cannot be read', async () => {
    const { moderationEnabled } = await import('@/lib/live/platform')
    await expect(moderationEnabled()).rejects.toThrow(/not readable/)
  })
})
