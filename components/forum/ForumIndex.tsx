'use client'

import Link from 'next/link'
import { Archive, ChevronDown } from 'lucide-react'
import type { CategoryView, ForumView, LastPost } from '@/lib/forum/types'
import { childForums, forumDescendants } from '@/lib/forum/model'
import { deltaChanges, forumActivity, toLiveContext, type LiveContextProps } from '@/lib/forum/live-merge'
import { useLive } from '@/lib/live/overlay'
import { useNames } from '@/lib/live/names'
import { isUnread, useSeen } from '@/lib/seen'
import { Time } from '@/components/ui/Time'
import { Avatar } from '@/components/ui/Avatar'
import { AuthorLink } from './AuthorLink'

const fmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export function ForumIndex({ categories, forums, names, ctx }: {
  categories: CategoryView[]
  forums: ForumView[]
  names: Record<string, string>
  ctx: LiveContextProps
}) {
  const live = useLive(ctx.snapshotAt)
  const activity = forumActivity(live, toLiveContext(ctx))
  const liveIds = [...activity.values()].map((a) => a.last?.authorId).filter((x): x is string => !!x)
  const nameOf = useNames(names, liveIds, live.profiles)
  const seen = useSeen()
  const unread = (f: ForumView) => !!f.lastPost && isUnread(seen, f.lastPost.at, seen.forums[f.id])

  const changes = deltaChanges(live, ctx.archive)
  const withLive = (f: ForumView): ForumView => {
    let threads = f.threadCount
    let posts = f.postCount
    // A last post hidden since the snapshot drops out (the next index picks the one before it).
    let last = f.lastPost && !changes.postGone(f.lastPost.postId) && !changes.threadGone(f.lastPost.threadId) ? f.lastPost : undefined
    for (const g of [f, ...forumDescendants(forums, f.id)]) {
      const a = activity.get(g.id)
      if (!a) continue
      threads += a.threads
      posts += a.posts
      if (a.last && (!last || a.last.at > last.at)) last = a.last
    }
    return { ...f, threadCount: threads, postCount: posts, lastPost: last }
  }

  if (!categories.length) {
    return (
      <div className="panel p-8 text-center">
        <h2 className="display text-xl">No forums yet</h2>
        <p className="mt-1 text-ink-2">The forum owner hasn&apos;t created any categories. Check back after the next index update.</p>
      </div>
    )
  }
  return (
    <div className="space-y-9">
      {categories.map((c) => {
        const top = childForums(forums.filter((f) => f.categoryId === c.id))
        if (!top.length) return null
        const heading = (
          <>
            <h2 id={`cat-${c.id}`} className="display scroll-mt-24 text-[1.4rem] leading-tight">{c.title}</h2>
            {c.description && <p className="mt-1 text-sm text-ink-2">{c.description}</p>}
          </>
        )
        const rows = (
          <ul className="divide-y divide-rule">
            {top.map((f) => (
              <ForumRow key={f.id} forum={withLive(f)} subs={childForums(forums, f.id)} nameOf={nameOf} unread={unread} />
            ))}
          </ul>
        )
        // Categories holding only archived forums start collapsed so live discussion leads.
        if (top.every((f) => f.archived)) {
          return (
            <details key={c.id} className="panel group overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 hover:bg-sunk/60 group-open:border-b group-open:border-rule">
                <Archive aria-hidden className="h-5 w-5 shrink-0 text-archive" />
                <div className="min-w-0 flex-1">
                  <h2 id={`cat-${c.id}`} className="font-semibold">{c.title}</h2>
                  <p className="text-sm text-ink-2">{top.length} read-only {top.length === 1 ? 'forum' : 'forums'}{c.description ? `. ${c.description}` : ''}</p>
                </div>
                <ChevronDown aria-hidden className="h-5 w-5 shrink-0 text-ink-2 transition-transform group-open:rotate-180" />
              </summary>
              {rows}
            </details>
          )
        }
        return (
          <section key={c.id} aria-labelledby={`cat-${c.id}`}>
            <header className="mb-3 px-1">{heading}</header>
            <div className="panel overflow-hidden">{rows}</div>
          </section>
        )
      })}
    </div>
  )
}

function ForumRow({ forum, subs, nameOf, unread }: { forum: ForumView; subs: ForumView[]; nameOf: (id: string) => string; unread: (f: ForumView) => boolean }) {
  const fresh = unread(forum)
  return (
    <li className={`relative grid gap-x-6 gap-y-2.5 px-5 py-4 md:grid-cols-[minmax(0,1fr)_6.5rem_15.5rem] md:items-center ${fresh ? 'before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-r before:bg-brand' : ''}`}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2">
          {forum.archived && <Archive aria-label="Archived" className="h-4 w-4 shrink-0 text-archive" />}
          <Link href={`/f/${forum.slug}/`} className={`text-[1.05rem] hover:text-dash ${fresh ? 'font-bold' : 'font-semibold'}`}>{forum.title}</Link>
          {fresh && <span className="rounded-full bg-brand/15 px-2 text-xs font-semibold leading-5 text-dash">New posts</span>}
        </p>
        {forum.description && <p className="mt-0.5 text-sm text-ink-2 line-clamp-2">{forum.description}</p>}
        {subs.length > 0 && (
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {subs.map((s) => <Link key={s.id} href={`/f/${s.slug}/`} className={`tap hover:text-dash ${unread(s) ? 'font-semibold text-ink' : 'text-ink-2'}`}>{s.title}</Link>)}
          </p>
        )}
      </div>
      <p className="flex gap-4 text-sm text-ink-2 md:flex-col md:gap-0.5 md:text-right">
        <span><span className="font-semibold text-ink tabnum">{fmt.format(forum.threadCount)}</span> {forum.threadCount === 1 ? 'thread' : 'threads'}</span>
        <span><span className="font-semibold text-ink tabnum">{fmt.format(forum.postCount)}</span> {forum.postCount === 1 ? 'post' : 'posts'}</span>
      </p>
      <div className="min-w-0">
        {forum.lastPost ? <LastPostCell last={forum.lastPost} nameOf={nameOf} /> : <span className="text-sm text-ink-2">{forum.threadCount ? '' : 'No threads yet'}</span>}
      </div>
    </li>
  )
}

export function LastPostCell({ last, nameOf }: { last: LastPost; nameOf: (id: string) => string }) {
  const name = last.archiveAuthor ?? nameOf(last.authorId)
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar seed={last.authorId + (last.archiveAuthor ?? '')} name={name} size={34} archive={!!last.archiveAuthor} />
      <div className="min-w-0 text-sm">
        <Link prefetch={false} href={`/t/${last.threadId}/${last.postId !== last.threadId ? `#post-${last.postId}` : ''}`} className="tap-y block font-medium hover:text-dash">
          <span className="block truncate">{last.threadTitle || 'New reply'}</span>
        </Link>
        <p className="truncate text-ink-2"><Time at={last.at} />, <AuthorLink id={last.authorId} name={name} archiveAuthor={last.archiveAuthor} className="text-ink-2" /></p>
      </div>
    </div>
  )
}
