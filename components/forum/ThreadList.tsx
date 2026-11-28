'use client'

import Link from 'next/link'
import { Lock, Pin } from 'lucide-react'
import type { ThreadSummary } from '@/lib/forum/types'
import { POSTS_PER_PAGE } from '@/lib/forum/types'
import { isUnread, useSeen } from '@/lib/seen'
import { Time } from '@/components/ui/Time'
import { Avatar } from '@/components/ui/Avatar'
import { AuthorLink } from './AuthorLink'

const fmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export function ThreadList({ threads, nameOf, showForum, forumTitle, emptyText = 'No threads yet.', label = 'Threads' }: {
  threads: ThreadSummary[]
  nameOf: (id: string) => string
  showForum?: boolean
  forumTitle?: (id: string) => string | undefined
  emptyText?: React.ReactNode
  label?: string
}) {
  const seen = useSeen()
  if (!threads.length) return <div className="panel px-4 py-10 text-center text-ink-2">{emptyText}</div>
  return (
    <ul className="panel divide-y divide-rule overflow-hidden" aria-label={label}>
      {threads.map((t) => {
        const author = t.archiveAuthor ?? nameOf(t.ownerId)
        const lastName = t.lastPostArchiveAuthor ?? nameOf(t.lastPostAuthorId)
        const pages = Math.max(1, Math.ceil((t.posts ?? t.replies + 1) / POSTS_PER_PAGE))
        const lastHref = `/t/${t.id}/${pages > 1 ? `page/${pages}/` : ''}${t.lastPostId ? `#post-${t.lastPostId}` : ''}`
        const unread = isUnread(seen, t.lastPostAt, seen.threads[t.id])
        return (
          <li key={t.id} className={`relative grid grid-cols-[2.5rem_1fr] gap-x-3.5 gap-y-1.5 px-4 py-3.5 md:grid-cols-[2.5rem_minmax(0,1fr)_6.5rem_10.5rem] md:items-center md:px-5 ${t.sticky ? 'bg-brand/[0.05]' : ''} ${unread ? 'before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-r before:bg-brand' : ''}`}>
            <Avatar seed={t.ownerId + (t.archiveAuthor ?? '')} name={author} size={40} archive={!!t.archiveAuthor} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2">
                {t.sticky && <span className="inline-flex items-center gap-1 rounded-full bg-brand/15 px-2 text-xs font-semibold leading-5 text-ink"><Pin aria-hidden className="h-3 w-3 text-dash" />Pinned</span>}
                {t.locked && <span className="inline-flex items-center gap-1 rounded-full bg-sunk px-2 text-xs font-semibold leading-5 text-ink-2"><Lock aria-hidden className="h-3 w-3" />Locked</span>}
                <Link prefetch={false} href={`/t/${t.id}/`} className={`tap-top text-[1.02rem] leading-snug hover:text-dash ${unread ? 'font-bold' : 'font-semibold'}`}>{t.title}</Link>
                {unread && <Link prefetch={false} href={lastHref} className="tap rounded-full bg-brand px-2 text-xs font-semibold leading-5 text-brand-ink">New</Link>}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
                <AuthorLink id={t.ownerId} name={author} archiveAuthor={t.archiveAuthor} className="text-ink-2" />
                <Time at={t.createdAt} />
                {showForum && forumTitle?.(t.forumId) && <span>in {forumTitle(t.forumId)}</span>}
                {pages > 1 && (
                  <span className="flex gap-1" aria-label="Thread pages">
                    {[...new Set([1, 2, pages - 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b).map((n, i, arr) => (
                      <span key={n} className="flex gap-1">
                        {i > 0 && n - arr[i - 1] > 1 && <span aria-hidden>…</span>}
                        <Link prefetch={false} href={n === 1 ? `/t/${t.id}/` : `/t/${t.id}/page/${n}/`} className="tap rounded-md border border-rule px-1.5 text-xs leading-5 hover:border-dash hover:text-dash" aria-label={`Page ${n}`}>{n}</Link>
                      </span>
                    ))}
                  </span>
                )}
                {t.tags.map((tag) => <Link prefetch={false} key={tag} href={`/tags/${tag}/`} className="chip tap">{tag}</Link>)}
              </p>
            </div>
            <p className="col-start-2 flex gap-3 text-sm text-ink-2 md:col-start-auto md:flex-col md:gap-0.5 md:text-right">
              <span><span className="font-semibold text-ink tabnum">{fmt.format(t.replies)}</span> {t.replies === 1 ? 'reply' : 'replies'}</span>
              {t.reactions > 0 && <span><span className="font-semibold text-ink tabnum">{fmt.format(t.reactions)}</span> {t.reactions === 1 ? 'reaction' : 'reactions'}</span>}
            </p>
            {t.replies === 0 ? <p className="hidden text-sm text-ink-2 md:block md:text-right">No replies yet</p> : <div className="col-start-2 -mt-1 text-sm md:col-start-auto md:mt-0 md:text-right">
              <span className="text-ink-2 md:hidden">Last reply </span>
              <Link prefetch={false} href={lastHref} className="tap-y text-ink-2 hover:text-dash"><Time at={t.lastPostAt} /></Link>
              <p className="hidden truncate md:block"><AuthorLink id={t.lastPostAuthorId} name={lastName} archiveAuthor={t.lastPostArchiveAuthor} className="text-ink-2" /></p>
            </div>}
          </li>
        )
      })}
    </ul>
  )
}
