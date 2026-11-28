'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Archive, Eye, EyeOff, Lock, Pin, Pencil } from 'lucide-react'
import type { MemberView, RawDoc, ReactionCounts } from '@/lib/forum/types'
import { POSTS_PER_PAGE } from '@/lib/forum/types'
import {
  archiveAuthor, byEffective, countReactions, effectiveAt, isHidden, isRetracted, mergeDocs, num, postBody, str, threadForumId, isLocked, threadPosts, threadTags,
} from '@/lib/forum/model'
import { editPost, editThread, react, reply, report, retractPost } from '@/lib/forum/actions'
import { useLive } from '@/lib/live/overlay'
import { useNames } from '@/lib/live/names'
import { useWatch } from '@/lib/watch'
import { useMarkSeen } from '@/lib/seen'
import { acceptsReplies, type LiveContextProps } from '@/lib/forum/live-merge'
import { getDoc, queryAll } from '@/lib/live/platform'
import { useSession } from '@/lib/session'
import { LOGIN_AVAILABLE } from '@/lib/host'
import { writeFailureMessage } from '@/lib/services/write-errors'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Pagination } from '@/components/ui/Pagination'
import { Time } from '@/components/ui/Time'
import { KeyNotice } from '@/components/site/KeyNotice'
import { Composer, type ComposerHandle } from './Composer'
import { PostCard, type PostActions } from './PostCard'

export interface ThreadPageProps {
  threadId: string
  thread: RawDoc | null
  crumbs: Array<{ href: string; label: string }>
  forumArchived: boolean
  posts: RawDoc[]
  firstNumber: number
  page: number
  pages: number
  postIndex: string[]
  reactions: Record<string, ReactionCounts>
  members: Record<string, MemberView>
  roles: Record<string, string>
  snapshotAt: number
  archive?: import('@/lib/forum/model').ArchiveRef
  sourceUrl?: string
  sourceName?: string
  /** Archived forums and staff, so live posts follow the same rules as the static index. */
  ctx?: LiveContextProps
  /** For threads newer than the snapshot: lets the page build its breadcrumbs. */
  forums?: Array<{ id: string; slug: string; title: string; parentForumId?: string; archived: boolean }>
}

const ID_PREFIX = 12

export function ThreadPage(props: ThreadPageProps) {
  const { threadId, page, pages, snapshotAt, archive } = props
  const router = useRouter()
  const { session, ready, signOut, keyState } = useSession()
  const live = useLive(snapshotAt)
  const composer = useRef<ComposerHandle>(null)
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<string | undefined>()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fetched, setFetched] = useState<{ thread: RawDoc | null; posts: RawDoc[]; truncated?: boolean; state: 'idle' | 'loading' | 'done' | 'missing' | 'error' }>(
    { thread: null, posts: [], state: props.thread ? 'done' : 'idle' })
  const [threadReactions, setThreadReactions] = useState<RawDoc[] | null>(null)
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [justWatched, setJustWatched] = useState(false)
  const canWrite = ready && !!session?.authKeyWif && LOGIN_AVAILABLE

  // Threads newer than the snapshot have no static data: read them live.
  useEffect(() => {
    if (props.thread) return
    let alive = true
    setFetched((f) => ({ ...f, state: 'loading' }))
    Promise.all([getDoc('thread', threadId), queryAll('post', { where: [['threadId', '==', threadId]], orderBy: [['$createdAt', 'asc']] }, 20)])
      .then(([t, p]) => alive && setFetched({ thread: t, posts: p.docs, truncated: p.truncated, state: t ? 'done' : 'missing' }))
      .catch(() => alive && setFetched((f) => ({ ...f, state: 'error' })))
    return () => { alive = false }
  }, [props.thread, threadId])

  // Exact reaction state for this thread (counts and the member's own reaction).
  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      queryAll('reaction', { where: [['threadId', '==', threadId]], orderBy: [['$createdAt', 'asc']] }, 20)
        .then((r) => alive && !r.truncated && setThreadReactions(r.docs)).catch(() => undefined)
    }, 600)
    return () => { alive = false; clearTimeout(t) }
  }, [threadId])

  const thread = useMemo(() => {
    const base = props.thread ?? fetched.thread
    if (!base) return null
    return mergeDocs([base], live.threads.filter((t) => t.id === threadId))[0]
  }, [props.thread, fetched.thread, live.threads, threadId])

  const livePosts = useMemo(() => live.posts.filter((p) => str(p, 'threadId') === threadId), [live.posts, threadId])
  const posts = useMemo(() => {
    if (!thread) return []
    if (!props.thread) return threadPosts(thread, mergeDocs(fetched.posts, livePosts), archive).posts
    const known = new Set(props.postIndex)
    const updated = mergeDocs(props.posts, livePosts.filter((p) => props.posts.some((q) => q.id === p.id)))
    const fresh = page === pages
      ? livePosts.filter((p) => !known.has(p.id.slice(0, ID_PREFIX)) && p.createdAt > snapshotAt)
      : []
    return [...updated.sort(byEffective(archive)), ...fresh.sort(byEffective(archive))]
  }, [thread, props.thread, props.posts, props.postIndex, fetched.posts, livePosts, page, pages, snapshotAt, archive])
  // The thread counts only while its opening post is visible (the snapshot's listable rule). Live-only
  // threads are checked in full; static ones through page 1, where the opening post is.
  const listable = useMemo(() => {
    if (!thread || isHidden(thread)) return false
    // A thread too long to load in full can't be judged here: fail closed (it isn't listed anywhere).
    if (!props.thread) return !fetched.truncated && threadPosts(thread, mergeDocs(fetched.posts, livePosts), archive).listable
    // Later pages don't hold the opening post; the live delta has it when it was moderated since.
    const opening = page === 1
      ? posts.find((p) => p.ownerId === thread.ownerId)
      : livePosts.find((p) => p.id.slice(0, ID_PREFIX) === props.postIndex[0])
    return !opening || (!isHidden(opening) && !isRetracted(opening))
  }, [thread, props.thread, props.postIndex, fetched.posts, fetched.truncated, livePosts, archive, page, posts])
  // Threads newer than the static index render on the 404 page; give the tab the thread's title.
  const liveTitle = !props.thread && thread && listable ? str(thread, 'title') : undefined
  const siteSuffix = useRef<string | null>(null)
  useEffect(() => {
    if (!liveTitle) return
    // The site name is whatever follows the last " | " of the title this page started with.
    siteSuffix.current ??= document.title.split(' | ').pop() ?? ''
    document.title = siteSuffix.current ? `${liveTitle} | ${siteSuffix.current}` : liveTitle
  }, [liveTitle])
  const newElsewhere = page < pages ? livePosts.filter((p) => p.createdAt > snapshotAt && !props.postIndex.includes(p.id.slice(0, ID_PREFIX))).length : 0

  const reactionDocs = useMemo(() => mergeDocs(threadReactions ?? [], live.reactions.filter((r) => str(r, 'threadId') === threadId)), [threadReactions, live.reactions, threadId])
  const counts = useMemo(() => {
    if (threadReactions === null) {
      const delta = countReactions(live.reactions.filter((r) => str(r, 'threadId') === threadId && (num(r, 'kind') ?? 0) > 0 && r.createdAt > snapshotAt))
      const out: Record<string, ReactionCounts> = JSON.parse(JSON.stringify(props.reactions))
      for (const [pid, c] of Object.entries(delta)) for (const [k, v] of Object.entries(c)) (out[pid] ??= {})[Number(k)] = (out[pid][Number(k)] ?? 0) + v
      return out
    }
    return countReactions(reactionDocs.filter((r) => (num(r, 'kind') ?? 0) > 0))
  }, [threadReactions, reactionDocs, live.reactions, props.reactions, threadId, snapshotAt])
  const mine = useMemo(() => {
    const out: Record<string, number> = {}
    if (session) for (const r of reactionDocs) if (r.ownerId === session.identityId) out[str(r, 'postId') ?? ''] = num(r, 'kind') ?? 0
    return out
  }, [reactionDocs, session])

  const totalPosts = props.thread ? props.postIndex.length + (page === pages ? posts.length - props.posts.length : 0) : posts.length
  const watch = useWatch(threadId, str(thread ?? undefined, 'title') ?? '', totalPosts)
  const markSeen = watch.markSeen
  useEffect(() => { if (thread && page === pages) markSeen() }, [thread, page, pages, markSeen])
  useMarkSeen('threads', thread ? threadId : undefined, posts.length ? Math.max(...posts.map((p) => effectiveAt(p, archive))) : undefined)
  const nameOf = useNames(
    Object.fromEntries(Object.values(props.members).filter((m) => m.name).map((m) => [m.id, m.name])),
    posts.map((p) => p.ownerId).concat(thread ? [thread.ownerId] : []),
    live.profiles,
  )

  // A permalink to a post on another page lands here: send it to the right page.
  useEffect(() => {
    const hash = decodeURIComponent(location.hash.replace(/^#post-/, ''))
    if (!hash || document.getElementById(`post-${hash}`)) return
    const i = props.postIndex.indexOf(hash.slice(0, ID_PREFIX))
    if (i < 0) return
    const target = Math.floor(i / POSTS_PER_PAGE) + 1
    if (target !== page) router.replace(`${target === 1 ? `/t/${threadId}/` : `/t/${threadId}/page/${target}/`}#post-${hash}`)
  }, [props.postIndex, page, threadId, router])

  const signer = () => {
    if (!session?.authKeyWif) throw new Error('Log in to write.')
    return { identityId: session.identityId, authKeyWif: session.authKeyWif }
  }
  const run = async (key: string, fn: () => Promise<unknown>): Promise<boolean> => {
    setBusy(key)
    setError(null)
    try {
      await fn()
      return true
    } catch (e) {
      const f = writeFailureMessage(e)
      setError(f.message)
      if (f.sessionLogout) void signOut()
      return false
    } finally {
      setBusy(null)
    }
  }

  const archivedForums = new Set([...(props.ctx?.archivedForums ?? []), ...(props.forums ?? []).filter((x) => x.archived).map((x) => x.id)])
  // Edits and reactions close with replies: locked, hidden, or in an archived (read-only) forum.
  const threadOpen = !!thread && acceptsReplies(thread, { archivedForums })
  const hiddenProfiles = new Set(live.profiles.filter((p) => isHidden(p)).map((p) => p.ownerId))
  const actions: PostActions = {
    canWrite: canWrite && threadOpen,
    canReport: canWrite && !!thread && !isHidden(thread),
    staff: canWrite && !!session && !!props.ctx?.staff.includes(session.identityId),
    busy,
    onQuote(post, name) {
      const text = postBody(post).split('\n').filter((l) => !l.startsWith('>')).join('\n').trim().slice(0, 600)
      composer.current?.insert(`> **${name} said:**\n${text.split('\n').map((l) => `> ${l}`).join('\n')}\n\n`)
      setReplyTo(post.id)
      document.getElementById('reply')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    },
    onEdit: (post, body) => run(post.id, () => editPost(signer(), post.id, body)),
    onRetract: (post) => void run(post.id, () => retractPost(signer(), post.id)),
    onReact: (post, kind) => void run(post.id, async () => {
      const doc = await react(signer(), post, kind)
      setThreadReactions((rs) => (rs ? mergeDocs(rs, [doc]) : rs))
    }),
    onReport: (post, reason, note) => run(post.id, () => report(signer(), post, reason, note)),
  }

  if (!thread) {
    return (
      <div className="max-w-xl py-2">
        {fetched.state === 'missing' ? (
          <><h1 className="display text-[2rem] leading-tight sm:text-[2.4rem]">Thread not found</h1><p className="mt-2 text-ink-2">It may have been removed by a moderator.</p></>
        ) : fetched.state === 'error' ? (
          <><h1 className="display text-[2rem] leading-tight sm:text-[2.4rem]">Couldn&apos;t reach Dash Platform</h1><p className="mt-2 text-ink-2">This thread is newer than the static index and has to load live. Check your connection and reload.</p></>
        ) : (
          <p className="text-ink-2" role="status">Loading the thread from Dash Platform…</p>
        )}
      </div>
    )
  }

  // A hidden thread's title, tags and author are hidden too: only staff see what was moderated.
  const viewerIsStaff = !!session && !!props.ctx?.staff.includes(session.identityId)
  if (!listable && !viewerIsStaff && (isHidden(thread) || props.thread || fetched.state === 'done')) {
    return (
      <div className="max-w-xl py-2">
        <h1 className="display text-[2rem] leading-tight sm:text-[2.4rem]">This thread isn&apos;t available</h1>
        <p className="mt-2 text-ink-2">Moderators hid it, or its author deleted the opening post. <Link className="link" href="/">Back to the forums</Link></p>
      </div>
    )
  }

  let crumbs = props.crumbs
  let forumArchived = props.forumArchived
  if (!props.thread && props.forums) {
    const byId = new Map(props.forums.map((f) => [f.id, f]))
    const chain = []
    let f = byId.get(threadForumId(thread))
    forumArchived = f?.archived ?? false
    while (f && chain.length < 6) { chain.unshift(f); f = f.parentForumId ? byId.get(f.parentForumId) : undefined }
    crumbs = [{ href: '/', label: 'Forums' }, ...chain.map((x) => ({ href: `/f/${x.slug}/`, label: x.title }))]
  }
  const title = str(thread, 'title') ?? '(untitled)'
  const locked = isLocked(thread)
  const imported = archiveAuthor(thread, archive)
  const opener = imported ?? nameOf(thread.ownerId)
  const ownThread = session?.identityId === thread.ownerId && !imported
  // A reply's forumId is the thread's original forum, so a thread moved out of an archived forum
  // stays closed too (consensus refuses the post).
  forumArchived = forumArchived || archivedForums.has(str(thread, 'forumId') ?? '')
  const canReply = canWrite && acceptsReplies(thread, { archivedForums }) && !forumArchived
  const hrefFor = (n: number) => (n === 1 ? `/t/${threadId}/` : `/t/${threadId}/page/${n}/`)

  const watchButton = (wide?: boolean) => (
    <button type="button" onClick={() => { setJustWatched(!watch.watching); watch.toggle() }} className={`btn btn-quiet shrink-0 ${wide ? 'w-full' : ''}`} data-pagefind-ignore>
      {watch.watching ? <><EyeOff aria-hidden className="h-4 w-4" />Unwatch</> : <><Eye aria-hidden className="h-4 w-4" />Watch</>}
    </button>
  )
  const starter = imported ? <span className="font-medium text-archive">{imported}</span> : <Link className="font-medium text-ink hover:text-dash" href={`/u/${thread.ownerId}/`}>{opener}</Link>
  const tags = threadTags(thread).map((t) => <Link prefetch={false} key={t} href={`/tags/${t}/`} className="chip tap">{t}</Link>)
  const original = imported && props.sourceUrl && num(thread, 'origId') ? `${props.sourceUrl.replace(/\/?$/, '/')}threads/${num(thread, 'origId')}/` : undefined
  // New replies on the last page count too (the banner above the posts links to them).
  const replies = Math.max(0, totalPosts + newElsewhere - 1)

  return (
    <div className="space-y-6">
      <Breadcrumbs items={crumbs} />
      <header className="space-y-3 xl:pr-[16rem]">
        {editingTitle ? (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => {
            e.preventDefault()
            void run('title', () => editThread(signer(), threadId, { title: titleDraft, tags: threadTags(thread) })).then((ok) => ok && setEditingTitle(false))
          }}>
            <input className="field flex-1 text-lg font-semibold" value={titleDraft} minLength={3} maxLength={150} onChange={(e) => setTitleDraft(e.target.value)} aria-label="Thread title" autoFocus />
            <button className="btn btn-primary" disabled={busy === 'title' || titleDraft.trim().length < 3}>Save title</button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditingTitle(false)}>Cancel</button>
          </form>
        ) : (
          <h1 className="display text-[1.85rem] leading-[1.1] sm:text-[2.35rem]">
            <span data-pagefind-meta="title">{title}</span>
            {ownThread && canWrite && threadOpen && (
              <button type="button" className="btn-ghost ml-1 align-middle" aria-label="Edit title" onClick={() => { setTitleDraft(title); setEditingTitle(true) }}>
                <Pencil className="h-4 w-4" />
              </button>
            )}
          </h1>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-2" data-pagefind-ignore>
          {thread.p.sticky === true && <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2.5 text-xs font-semibold leading-6 text-ink"><Pin aria-hidden className="h-3.5 w-3.5 text-dash" />Pinned</span>}
          {locked && <span className="inline-flex items-center gap-1 rounded-full bg-sunk px-2.5 text-xs font-semibold leading-6 text-ink-2"><Lock aria-hidden className="h-3.5 w-3.5" />Locked</span>}
          <span>Started by {starter}, <Time at={effectiveAt(thread, archive)} /></span>
          <span className="tabnum">{replies.toLocaleString('en-US')} {replies === 1 ? 'reply' : 'replies'}</span>
          {tags}
          <span className="ml-auto xl:hidden">{watchButton()}</span>
        </div>
        {justWatched && watch.watching && (
          <p role="status" className="text-sm text-ink-2" data-pagefind-ignore>
            Watching. New replies show on <Link className="link" href="/watched/">Watched threads</Link>. The list is kept in this browser.
          </p>
        )}
        {imported && (
          <p className="flex items-start gap-2 rounded-lg bg-archive-wash px-3.5 py-2.5 text-sm text-archive" data-pagefind-ignore>
            <Archive aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Imported from {props.sourceName ?? 'the forum archive'}. Names and dates are from the original.{' '}
              {original ? <a className="underline" href={original} rel="nofollow noopener">View the original thread</a> : null}
            </span>
          </p>
        )}
        {isHidden(thread) && <p className="flex items-center gap-2 rounded-lg bg-danger/10 px-3.5 py-2.5 text-sm text-danger"><EyeOff aria-hidden className="h-4 w-4" />Moderators hid this thread. Its posts are no longer shown.</p>}
      </header>
      {!isHidden(thread) && (
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_14rem]">
      <div className="min-w-0 space-y-5">
      <Pagination page={page} pages={pages} href={hrefFor} label="Thread pages, top" />
      <div className="panel divide-y divide-rule overflow-hidden">
        {posts.map((p, i) => (
          <PostCard key={p.id} post={p} n={props.firstNumber + i} threadId={threadId} name={nameOf(p.ownerId)} member={hiddenProfiles.has(p.ownerId) ? undefined : props.members[p.ownerId]}
            role={props.roles[p.ownerId]} archive={archive} sourceUrl={props.sourceUrl} importedThread={!!imported} reactions={counts[p.id] ?? {}} mine={mine[p.id] ?? 0}
            me={session?.identityId ?? null} actions={actions} />
        ))}
      </div>
      {newElsewhere > 0 && (
        <p className="rounded-lg bg-brand/10 px-3.5 py-2.5 text-sm"><Link className="link font-medium" href={hrefFor(pages)}>{newElsewhere} new {newElsewhere === 1 ? 'reply' : 'replies'} on the last page</Link></p>
      )}
      <Pagination page={page} pages={pages} href={hrefFor} label="Thread pages, bottom" />

      <section id="reply" aria-label="Reply" className="scroll-mt-24" data-pagefind-ignore>
        {locked ? (
          <p className="panel flex items-center gap-2 px-5 py-4 text-ink-2"><Lock aria-hidden className="h-4 w-4" />Locked. No new replies can be posted.</p>
        ) : forumArchived ? (
          <p className="panel flex items-center gap-2 px-5 py-4 text-ink-2"><Archive aria-hidden className="h-4 w-4" />This forum is archived and read only.</p>
        ) : canReply ? (
          <Composer ref={composer} value={draft} onChange={setDraft} busy={busy === 'reply'} submitLabel="Post reply" label="Write a reply"
            placeholder="Write a reply…"
            onSubmit={() => void run('reply', async () => {
              await reply(signer(), thread, draft, replyTo)
              setDraft('')
              setReplyTo(undefined)
              if (page !== pages) router.push(hrefFor(pages) + '#reply')
            })} />
        ) : session && keyState !== 'ready' && acceptsReplies(thread, { archivedForums }) ? (
          <KeyNotice />
        ) : ready && LOGIN_AVAILABLE ? (
          <div className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-ink-2">Log in with your Dash wallet to reply.</p>
            <Link prefetch={false} href={`/login/?next=${encodeURIComponent(hrefFor(page) + '#reply')}`} className="btn btn-primary">Log in with Dash</Link>
          </div>
        ) : null}
      </section>
      </div>
      <aside aria-label="Thread" className="hidden xl:block" data-pagefind-ignore>
        <div className="sticky top-24 space-y-5 text-sm">
          {watchButton(true)}
          <dl className="space-y-3 border-t border-rule pt-4">
            <div><dt className="text-ink-2">Started by</dt><dd className="mt-0.5">{starter}</dd></div>
            <div><dt className="text-ink-2">Started</dt><dd className="mt-0.5"><Time at={effectiveAt(thread, archive)} /></dd></div>
            <div><dt className="text-ink-2">Replies</dt><dd className="mt-0.5 tabnum">{replies.toLocaleString('en-US')}</dd></div>
            {pages > 1 && <div><dt className="text-ink-2">Page</dt><dd className="mt-0.5 tabnum">{page} of {pages}</dd></div>}
          </dl>
          <ul className="space-y-1.5 border-t border-rule pt-4">
            <li><a href="#main" className="text-dash hover:underline">Back to top</a></li>
            {pages > 1 && page !== pages && <li><Link prefetch={false} href={hrefFor(pages)} className="text-dash hover:underline">Latest replies</Link></li>}
            {!locked && !forumArchived && (session || LOGIN_AVAILABLE) && <li><a href="#reply" className="text-dash hover:underline">Reply</a></li>}
            {original && <li><a href={original} rel="nofollow noopener" className="text-dash hover:underline">Original thread</a></li>}
          </ul>
        </div>
      </aside>
      </div>
      )}
      {error && busy === null && (
        <div role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl items-start gap-3 rounded-lg border border-danger/40 bg-sheet px-4 py-3 text-sm shadow-lg">
          <p className="flex-1 text-danger">{error}</p>
          <button type="button" className="btn-ghost" onClick={() => setError(null)} aria-label="Dismiss">Dismiss</button>
        </div>
      )}
    </div>
  )
}
