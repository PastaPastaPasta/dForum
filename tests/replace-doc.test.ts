import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceDoc } from '../scripts/lib/replace-doc.mjs'

const current = { $id: 'doc', $revision: 1 }
const atRevision = (revision: number) => ({ toJSON: () => ({ $revision: revision }) })

function run(get: () => Promise<unknown>) {
  const ctx = { sdkMod: { Document: class {} }, sdk: { documents: { replace: vi.fn(async () => {}), get } }, contractId: 'contract' }
  return replaceDoc(ctx, { identityId: 'owner', key: {}, signer: {} }, 'forum', current, {})
}

async function failure(promise: Promise<unknown>) {
  const caught = promise.then(() => { throw new Error('expected a rejection') }, (e: Error) => e)
  await vi.runAllTimersAsync()
  return caught
}

describe('replaceDoc', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('surfaces the last read error and does not sleep after the last read', async () => {
    const start = Date.now()
    const readTimes: number[] = []
    const get = vi.fn(async () => {
      readTimes.push(Date.now() - start)
      throw new Error(`read ${readTimes.length} failed`)
    })
    const error = await failure(run(get))
    expect(error.message).toBe('forum doc: replace did not land (last read error: read 10 failed)')
    expect((error.cause as Error).message).toBe('read 10 failed')
    expect(get).toHaveBeenCalledTimes(10)
    expect(readTimes[9]).toBe(27_000)
    expect(Date.now() - start).toBe(readTimes[9])
  })

  it('keeps an earlier read error when later reads return the old revision', async () => {
    const get = vi.fn(async () => atRevision(1) as unknown).mockRejectedValueOnce('dapi unavailable')
    expect((await failure(run(get))).message).toContain('last read error: dapi unavailable')
  })

  it('reports no read error when every read succeeded', async () => {
    const error = await failure(run(async () => atRevision(1)))
    expect(error.message).toBe('forum doc: replace did not land')
  })

  it('returns without sleeping once the new revision is visible', async () => {
    await run(async () => atRevision(2))
    expect(vi.getTimerCount()).toBe(0)
  })

  it('recovers when a read fails before the new revision is visible', async () => {
    const get = vi.fn(async () => atRevision(2)).mockRejectedValueOnce(new Error('timeout'))
    const done = run(get)
    await vi.runAllTimersAsync()
    await expect(done).resolves.toBeUndefined()
    expect(get).toHaveBeenCalledTimes(2)
  })
})
