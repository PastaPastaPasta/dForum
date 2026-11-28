import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawDoc } from '@/lib/forum/types'
import { deltaChanges, newPosts } from '@/lib/forum/live-merge'

// The overlay against an in-memory Platform: page queries are answered from `store`.
const SNAP = 1_000_000_000
const doc = (id: string, ownerId: string, createdAt: number, p: Record<string, unknown>): RawDoc =>
  ({ id, ownerId, revision: 1, createdAt, updatedAt: createdAt, p })
const store: { posts: RawDoc[]; threads: RawDoc[]; moderated?: boolean; getDocFails?: boolean; lieNotFound?: boolean; lagging?: (type: string, opts: { where?: Array<[string, string, unknown]>; startAfter?: string; startAt?: string }) => boolean; lagBelow?: number; onQuery?: (type: string, opts: { where?: Array<[string, string, unknown]>; startAfter?: string; startAt?: string }) => void; queries?: string[] } = { posts: [], threads: [] }

vi.mock('@/lib/live/platform', () => ({
  moderationEnabled: async () => store.moderated ?? true,
  getDoc: async (type: string, id: string) => {
    if (store.getDocFails) throw new Error('unavailable')
    return (type === 'post' ? store.posts : store.threads).find((d) => d.id === id) ?? null
  },
  queryPage: async (type: string, opts: { where?: Array<[string, string, unknown]>; orderBy?: Array<[string, string]>; limit?: number; startAfter?: string; startAt?: string }) => {
    store.onQuery?.(type, opts)
    store.queries?.push(`${type}:${opts.where?.map((w) => w[0] + w[1]).join('&')}`)
    let docs = type === 'post' ? store.posts : type === 'thread' ? store.threads : []
    for (const [f, op, v] of opts.where ?? []) {
      if (f === '$updatedAt' && op === '>=') docs = docs.filter((d) => d.updatedAt >= (v as number))
      else if (f === '$updatedAt' && op === '>') docs = docs.filter((d) => d.updatedAt > (v as number))
      else if (f === '$moderatedAt') docs = []
      else if (f === 'threadId') docs = docs.filter((d) => d.p.threadId === v)
      else if (f === '$id') docs = docs.filter((d) => (v as string[]).includes(d.id))
    }
    const key = opts.orderBy?.[0]?.[0]
    docs = [...docs].sort((a, b) => (key === '$updatedAt' ? a.updatedAt - b.updatedAt : key === '$createdAt' ? a.createdAt - b.createdAt : 0) || (a.id < b.id ? -1 : 1))
    const start = opts.startAfter ?? opts.startAt
    if (start && store.lieNotFound) throw new Error('start document not found error')
    if (start) {
      // As drive does: the start document must exist now, and is placed at its current value; one
      // outside the range starts the page at the range's start.
      if (!(type === 'post' ? store.posts : store.threads).some((d) => d.id === start)) throw new Error('StartDocumentNotFound: start document not found')
      const at = docs.findIndex((d) => d.id === start)
      if (at >= 0) docs = docs.slice(opts.startAt ? at : at + 1)
    }
    if (store.lagging?.(type, opts)) docs = docs.filter((d) => d.updatedAt < (store.lagBelow ?? Infinity))
    const limit = opts.limit ?? 100
    if (limit > 100) throw new Error(`query invalid limit error: limit ${limit} greater than max limit 100`)
    const page = docs.slice(0, limit)
    return { docs: page, last: page[page.length - 1]?.id, full: page.length >= limit }
  },
}))
const hook: { sub?: (cb: () => void) => () => void; get?: () => unknown } = {}
vi.mock('react', () => ({ useSyncExternalStore: (sub: typeof hook.sub, get: typeof hook.get) => { hook.sub = sub; hook.get = get; return get?.() } }))

describe('overlay heads', () => {
  it('loads every active thread up to its opening post within one poll', async () => {
    ;(globalThis as { window?: unknown }).window = {}
    ;(globalThis as { document?: unknown }).document = { visibilityState: 'hidden', addEventListener() {} }
    // 60 older threads with a reply each after the snapshot (past any per-poll cap)…
    for (let i = 0; i < 60; i++) {
      const id = `T${String(i).padStart(2, '0')}`
      store.threads.push(doc(id, `u${i}`, SNAP - 86_400_000, { forumId: 'F', title: id }))
      store.posts.push(doc(`O${id}`, `u${i}`, SNAP - 86_400_000 + 1, { threadId: id, forumId: 'F', body: 'open' }))
      store.posts.push(doc(`R${id}`, 'x', SNAP + 60_000 + i * 30_000, { threadId: id, forumId: 'F', body: 'reply' }))
    }
    // …and one whose opening post came after five early replies by someone else.
    store.threads.push(doc('LATE', 'alice', SNAP - 86_400_000, { forumId: 'F', title: 'late opening' }))
    for (let i = 1; i <= 5; i++) store.posts.push(doc(`E${i}`, 'mallory', SNAP - 86_400_000 + i, { threadId: 'LATE', forumId: 'F', body: 'early' }))
    store.posts.push(doc('LOPEN', 'alice', SNAP - 86_400_000 + 10, { threadId: 'LATE', forumId: 'F', body: 'open' }))
    store.posts.push(doc('LREPLY', 'bob', SNAP + 5_000, { threadId: 'LATE', forumId: 'F', body: 'reply' }))

    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    const state = hook.get?.() as { threads: RawDoc[]; posts: RawDoc[]; heads: Record<string, number> }
    expect(Object.keys(state.heads)).toHaveLength(61)
    expect(newPosts(state, { snapshotAt: SNAP })).toHaveLength(61)
    expect(deltaChanges(state).threadGone('LATE')).toBe(false)
  })
})

describe('overlay scan', () => {
  beforeEach(() => { vi.resetModules(); store.posts = []; store.threads = [] })
  it('catches up after a burst larger than one capped poll (no overlap livelock)', async () => {
    store.threads.push(doc('BURST', 'archivist', SNAP + 1, { forumId: 'F', title: 'burst' }))
    for (let i = 0; i < 1500; i++) store.posts.push(doc(`B${String(i).padStart(4, '0')}`, 'archivist', SNAP + 1000 + i * 40, { threadId: 'BURST', forumId: 'F', body: 'b' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 4; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.filter((p) => p.id.startsWith('B'))).toHaveLength(1500)
    expect(state.truncated).toBe(false)
  })
})

describe('overlay scan resume', () => {
  beforeEach(() => { vi.resetModules(); store.posts = []; store.threads = [] })
  it('survives the parked tie document being deleted before the resume', async () => {
    store.threads.push(doc('FLOOD', 'spam', SNAP + 1, { forumId: 'F', title: 'flood' }))
    // 1,200 posts in one block (one $updatedAt): more than one capped poll.
    for (let i = 0; i < 1200; i++) store.posts.push(doc(`S${String(i).padStart(4, '0')}`, 'spam', SNAP + 5000, { threadId: 'FLOOD', forumId: 'F', body: 's' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    // Moderators delete the flood before the next poll; a real reply follows.
    store.posts = []
    store.threads.push(doc('REAL', 'bob', SNAP + 9000, { forumId: 'F', title: 'real' }))
    store.posts.push(doc('ROPEN', 'bob', SNAP + 9001, { threadId: 'REAL', forumId: 'F', body: 'hello' }))
    for (let i = 0; i < 3; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; status: string }
    expect(state.posts.some((p) => p.id === 'ROPEN')).toBe(true)
  })
})

describe('overlay archive detection', () => {
  beforeEach(() => { vi.resetModules(); store.posts = []; store.threads = [] })
  it('ignores orig* fields on a member thread: the chain-first owner post is the opening post', async () => {
    store.threads.push(doc('FAKE', 'mallory', SNAP - 86_400_000, { forumId: 'F', title: 'fake archive', origId: 1, origCreatedAt: 1 }))
    const d = { ...doc('D', 'mallory', SNAP - 86_399_999, { threadId: 'FAKE', forumId: 'F', body: 'abuse', origId: 2, origCreatedAt: 1000 }), moderatedAt: SNAP + 10, p: { threadId: 'FAKE', forumId: 'F', body: 'abuse', origId: 2, origCreatedAt: 1000, modState: 1 } }
    store.posts.push(d, doc('E', 'mallory', SNAP - 86_399_998, { threadId: 'FAKE', forumId: 'F', body: 'cover', origId: 3, origCreatedAt: 1 }))
    store.posts.push(doc('BUMP', 'mallory', SNAP + 20, { threadId: 'FAKE', forumId: 'F', body: 'bump' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    const state = hook.get?.() as { threads: RawDoc[]; posts: RawDoc[]; heads: Record<string, number> }
    expect(state.heads.FAKE).toBe(SNAP - 86_399_999)
    expect(newPosts(state, { snapshotAt: SNAP })).toHaveLength(0)
  })
})

describe('overlay tie blocks', () => {
  beforeEach(() => { vi.resetModules(); store.posts = []; store.threads = []; store.onQuery = undefined; store.moderated = undefined; store.queries = undefined; store.getDocFails = undefined; store.lieNotFound = undefined; store.lagging = undefined; store.lagBelow = undefined
    ;(globalThis as { window?: unknown }).window = {}
    ;(globalThis as { document?: unknown }).document = { visibilityState: 'hidden', addEventListener() {} }
  })
  const block = () => {
    store.threads.push(doc('BLK', 'spam', SNAP + 1, { forumId: 'F', title: 'block' }))
    for (let i = 0; i < 1500; i++) store.posts.push(doc(`K${String(i).padStart(4, '0')}`, 'spam', SNAP + 5000, { threadId: 'BLK', forumId: 'F', body: 'k' }))
  }
  it('reads an untouched 1,500-post block in full and catches up', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 4; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(1500)
    expect(state.truncated).toBe(false)
  })
  it('keeps catching up after an overlap re-read lands in a big block', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 4; i++) await overlay.refreshLive()
    // Later activity, then more polls (each re-reads the 2-minute overlap, which holds the block).
    store.threads.push(doc('AFTER', 'bob', SNAP + 60_000, { forumId: 'F', title: 'after' }))
    store.posts.push(doc('AOPEN', 'bob', SNAP + 60_001, { threadId: 'AFTER', forumId: 'F', body: 'after' }))
    for (let i = 0; i < 6; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.some((p) => p.id === 'AOPEN')).toBe(true)
    expect(state.truncated).toBe(false)
  })
  it('re-reads the block when the parked document moves while the page is read', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    // A moderator edit moves the parked post after the resume check, before the query resolves it.
    store.onQuery = (type, opts) => {
      if (type !== 'post' || !opts.startAt) return
      const parked = store.posts.find((d) => d.id === opts.startAt)
      if (parked) parked.updatedAt = SNAP + 600_000
      store.onQuery = undefined
    }
    store.posts.push(doc('ZLATER', 'bob', SNAP + 600_001, { threadId: 'BLK', forumId: 'F', body: 'z' }))
    for (let i = 0; i < 5; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(1500)
    expect(state.truncated).toBe(false)
  })
  it('skips moderation scans only when the contract has no moderation', async () => {
    block()
    store.moderated = false
    store.queries = []
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    expect(store.queries?.some((q) => q.includes('$moderatedAt'))).toBe(false)
    expect(store.queries?.some((q) => q.includes('$updatedAt'))).toBe(true)
  })
  it('moves past a tie page whose last document is edited during the next page', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    store.onQuery = (type, opts) => {
      if (type !== 'post' || opts.startAt !== 'K0299') return
      const parked = store.posts.find((d) => d.id === 'K0299')
      if (parked) parked.updatedAt = SNAP + 600_000
      store.onQuery = undefined
    }
    store.posts.push(doc('ZLATER', 'bob', SNAP + 600_001, { threadId: 'BLK', forumId: 'F', body: 'z' }))
    for (let i = 0; i < 6; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(1500)
    expect(state.truncated).toBe(false)
  })
  it('reads through a big tie block without reading the cursor document', async () => {
    block()
    store.getDocFails = true
    store.posts.push(doc('ZLATER', 'bob', SNAP + 600_001, { threadId: 'BLK', forumId: 'F', body: 'z' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 4; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(1500)
    expect(state.posts.some((p) => p.id === 'ZLATER')).toBe(true)
    expect(state.truncated).toBe(false)
  })
  it('never trusts a page after a moved cursor it could not read', async () => {
    for (let i = 0; i < 2500; i++) store.posts.push(doc(`K${String(i).padStart(4, '0')}`, 'spam', SNAP + 5000, { threadId: 'BLK', forumId: 'F', body: 'k' }))
    store.threads.push(doc('BLK', 'spam', SNAP + 1, { forumId: 'F', title: 'block' }))
    for (let i = 0; i < 50; i++) store.posts.push(doc(`M${String(i).padStart(2, '0')}`, 'bob', SNAP + 6000 + i, { threadId: 'BLK', forumId: 'F', body: 'm' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    // The parked post is edited between polls, and reads of it fail for a while.
    const parked = store.posts.find((d) => d.id === 'K0999') as RawDoc
    parked.updatedAt = SNAP + 600_000
    store.posts.push(doc('ZLATER', 'bob', SNAP + 600_001, { threadId: 'BLK', forumId: 'F', body: 'z' }))
    store.getDocFails = true
    for (let i = 0; i < 3; i++) await overlay.refreshLive()
    store.getDocFails = false
    for (let i = 0; i < 8; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(2500)
    expect(state.posts.filter((p) => p.id.startsWith('M'))).toHaveLength(50)
    expect(state.truncated).toBe(false)
  })
  it('falls back one page, not to the block start, when the cursor document keeps moving', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    let polls = 0
    for (; polls < 20; polls++) {
      await overlay.refreshLive()
      if (!(hook.get?.() as { truncated: boolean }).truncated && polls > 0) break
      // The block's owner edits whichever post readers are parked after.
      const parked = [...store.posts].filter((d) => d.updatedAt === SNAP + 5000).sort((a, b) => (a.id < b.id ? -1 : 1))[999]
      if (parked) parked.updatedAt = SNAP + 700_000 + polls
    }
    expect(polls).toBeLessThan(6)
    const state = hook.get?.() as { posts: RawDoc[] }
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(1500)
  })
  it('re-reads a big overlap without reporting truncation', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 4; i++) await overlay.refreshLive()
    const seen: boolean[] = []
    for (let i = 0; i < 6; i++) { await overlay.refreshLive(); seen.push((hook.get?.() as { truncated: boolean }).truncated) }
    expect(seen).not.toContain(true)
  })
  it('settles after one overlap re-read: later polls read only the newest block', async () => {
    block()
    store.posts.push(doc('ZTIP', 'bob', SNAP + 9000, { threadId: 'BLK', forumId: 'F', body: 'z' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 6; i++) await overlay.refreshLive()
    store.queries = []
    for (let i = 0; i < 3; i++) await overlay.refreshLive()
    // One query per scanned type and field: the 1,500-post block below the watermark isn't re-read.
    expect(store.queries.length).toBeLessThanOrEqual(3 * 7)
    expect((hook.get?.() as { truncated: boolean }).truncated).toBe(false)
  })
  it('settled polls resume at the newest document, even when the newest block is big', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    for (let i = 0; i < 6; i++) await overlay.refreshLive()
    store.queries = []
    for (let i = 0; i < 3; i++) await overlay.refreshLive()
    expect(store.queries.length).toBeLessThanOrEqual(3 * 7)
    store.posts.push(doc('ZNEW', 'bob', SNAP + 9000, { threadId: 'BLK', forumId: 'F', body: 'z' }))
    await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; truncated: boolean }
    expect(state.posts.some((p) => p.id === 'ZNEW')).toBe(true)
    expect(state.truncated).toBe(false)
  })
  it('fails visibly, instead of re-reading forever, when a node lies that the cursor is gone', async () => {
    block()
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    await overlay.refreshLive()
    store.lieNotFound = true
    for (let i = 0; i < 3; i++) await overlay.refreshLive()
    expect((hook.get?.() as { status: string }).status).toBe('offline')
    store.lieNotFound = false
    for (let i = 0; i < 3; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[]; status: string; truncated: boolean }
    expect(state.status).toBe('live')
    expect(state.posts.filter((p) => p.id.startsWith('K'))).toHaveLength(1500)
  })
  it('fills in the newest block after a lagging node answered part of it short', async () => {
    store.threads.push(doc('TIP', 'bob', SNAP + 1, { forumId: 'F', title: 'tip' }))
    store.posts.push(doc('TOPEN', 'bob', SNAP + 2, { threadId: 'TIP', forumId: 'F', body: 'open' }))
    for (let i = 0; i < 150; i++) store.posts.push(doc(`V${String(i).padStart(3, '0')}`, 'mod', SNAP + 8000, { threadId: 'TIP', forumId: 'F', body: 'v' }))
    const overlay = await import('@/lib/live/overlay')
    overlay.useLive(SNAP)
    hook.sub?.(() => undefined)
    // Page 2 of the first poll and the overlap re-read of the next are answered by a node that hasn't
    // applied the newest block yet.
    let n = 0
    store.lagBelow = SNAP + 8000
    store.lagging = (type, opts) => type === 'post' && opts.where?.[0]?.[0] === '$updatedAt' && [2, 4].includes(++n)
    for (let i = 0; i < 4; i++) await overlay.refreshLive()
    const state = hook.get?.() as { posts: RawDoc[] }
    expect(state.posts.filter((p) => p.id.startsWith('V'))).toHaveLength(150)
  })

})
