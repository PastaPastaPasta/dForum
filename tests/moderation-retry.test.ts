import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawDoc } from '@/lib/forum/types'

const STALE = 'Identity M is trying to set an invalid identity nonce. The current identity nonce is 7, we are setting 7, error is nonce already present at tip (code 40204)'
const calls = { write: 0, refresh: 0 }
const behaviour: { write: Array<Error | null>; refresh: Error | null; doc: RawDoc | null } = { write: [], refresh: null, doc: null }

vi.mock('@/lib/services/evo-sdk-service', () => ({
  getSdk: async () => ({
    contracts: {
      moderatorChangeDocumentFields: async () => {
        const e = behaviour.write[calls.write++]
        if (e) throw e
      },
    },
    wasm: {
      refreshIdentityNonce: async () => {
        calls.refresh++
        if (behaviour.refresh) throw behaviour.refresh
      },
    },
  }),
  getSdkClasses: async () => ({}),
}))
vi.mock('@/lib/live/platform', () => ({ getDoc: async () => behaviour.doc }))
vi.mock('@dashevo/evo-sdk', () => ({ Identifier: { fromBase58: (s: string) => s } }))
vi.mock('@/lib/constants', () => ({ CONTRACT_ID: 'C', NETWORK: 'testnet' }))

const moderator = { identityId: 'M', signer: {}, wasmIdentity: {} } as never

async function hide() {
  const { changeDocumentFields } = await import('@/lib/services/moderation-service')
  const run = changeDocumentFields(moderator, 'thread', 'T', { modState: 1 })
  run.catch(() => undefined)
  await vi.runAllTimersAsync()
  return run
}

describe('moderator writes after a stale nonce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    calls.write = 0
    calls.refresh = 0
    behaviour.write = []
    behaviour.refresh = null
    behaviour.doc = null
  })
  afterEach(() => vi.useRealTimers())

  it('reports success without resending when the change already landed', async () => {
    behaviour.write = [new Error(STALE)]
    behaviour.doc = { id: 'T', ownerId: 'O', revision: 2, createdAt: 0, updatedAt: 0, moderatedBy: 'M', moderatedAt: Date.now(), p: { modState: 1 } }
    await expect(hide()).resolves.toBeUndefined()
    expect(calls).toEqual({ write: 1, refresh: 0 })
  })

  it('does not count another moderator\'s change as this one', async () => {
    behaviour.write = [new Error(STALE), null]
    behaviour.doc = { id: 'T', ownerId: 'O', revision: 2, createdAt: 0, updatedAt: 0, moderatedBy: 'X', moderatedAt: Date.now(), p: { modState: 1 } }
    await expect(hide()).resolves.toBeUndefined()
    expect(calls).toEqual({ write: 2, refresh: 1 })
  })

  it('reloads the nonce and resends once when the change did not land', async () => {
    behaviour.write = [new Error(STALE), null]
    await expect(hide()).resolves.toBeUndefined()
    expect(calls).toEqual({ write: 2, refresh: 1 })
  })

  it('keeps the original error when the nonce reload fails', async () => {
    behaviour.write = [new Error(STALE)]
    behaviour.refresh = new Error('network down')
    await expect(hide()).rejects.toThrow(/nonce already present/)
    expect(calls.write).toBe(1)
  })

  it('does not retry other errors', async () => {
    behaviour.write = [new Error('Identity M does not moderate this contract')]
    await expect(hide()).rejects.toThrow(/does not moderate/)
    expect(calls).toEqual({ write: 1, refresh: 0 })
  })
})
