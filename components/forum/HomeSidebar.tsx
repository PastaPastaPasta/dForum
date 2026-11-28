'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import type { RawDoc, SiteFile } from '@/lib/forum/types'
import { archiveRef, excerpt, postBody, str, archiveAuthor, effectiveAt } from '@/lib/forum/model'
import { deltaChanges, newPosts, toLiveContext, type LiveContextProps } from '@/lib/forum/live-merge'
import { useLive } from '@/lib/live/overlay'
import { useNames } from '@/lib/live/names'
import { Time } from '@/components/ui/Time'
import { Avatar } from '@/components/ui/Avatar'
import { AuthorLink } from './AuthorLink'

type Latest = SiteFile['latestPosts'][number]

export function HomeSidebar({ site, names, ctx }: { site: SiteFile; names: Record<string, string>; ctx: LiveContextProps }) {
  const live = useLive(site.snapshotAt)
  const archive = useMemo(() => archiveRef(site.settings), [site.settings])
  // Excerpts are built only for the eight shown: during a backfill the delta holds thousands of posts.
  const latest = useMemo(() => {
    const fresh: Array<Latest & { source?: RawDoc }> = newPosts(live, toLiveContext(ctx)).map(({ post: p, thread }) => ({
      source: p, postId: p.id, threadId: thread.id, threadTitle: str(thread, 'title') ?? '', at: effectiveAt(p, archive),
      authorId: p.ownerId, archiveAuthor: archiveAuthor(p, archive), forumId: str(thread, 'forumId') ?? '', excerpt: '',
    }))
    // Static entries drop out as soon as the live delta shows their thread or post hidden.
    const changes = deltaChanges(live, archive)
    const still = site.latestPosts
      .filter((l) => !changes.threadGone(l.threadId) && !changes.postGone(l.postId))
      .map((l) => { const t = changes.thread(l.threadId); return t ? { ...l, threadTitle: str(t, 'title') ?? l.threadTitle } : l })
    const seen = new Set<string>()
    return [...fresh, ...(still as Array<Latest & { source?: RawDoc }>)]
      .sort((a, b) => b.at - a.at)
      .filter((p) => (seen.has(p.threadId) ? false : (seen.add(p.threadId), true)))
      .slice(0, 8)
      .map(({ source, ...l }): Latest => (source ? { ...l, excerpt: excerpt(postBody(source), 140) } : l))
  }, [live, ctx, site.latestPosts, archive])
  const nameOf = useNames(names, latest.map((l) => l.authorId), live.profiles)

  return (
    <aside className="grid content-start gap-8 md:grid-cols-2 xl:grid-cols-1" aria-label="Forum activity">
      <section aria-labelledby="latest-h">
        <h2 id="latest-h" className="display mb-3 px-1 text-[1.4rem] leading-tight">Latest posts</h2>
        <div className="panel overflow-hidden">
          {latest.length === 0 ? (
            <p className="px-4 py-3 text-sm text-ink-2">Nothing posted yet.</p>
          ) : (
            <ul className="divide-y divide-rule">
              {latest.map((l) => {
                const name = l.archiveAuthor ?? nameOf(l.authorId)
                return (
                  <li key={l.postId} className="flex gap-3 px-4 py-3">
                    <Avatar seed={l.authorId + (l.archiveAuthor ?? '')} name={name} size={30} archive={!!l.archiveAuthor} />
                    <div className="min-w-0 text-sm">
                      <Link href={`/t/${l.threadId}/#post-${l.postId}`} className="tap-y block font-semibold leading-snug hover:text-dash"><span className="line-clamp-2">{l.threadTitle || 'New reply'}</span></Link>
                      <p className="mt-0.5 truncate text-ink-2"><AuthorLink id={l.authorId} name={name} archiveAuthor={l.archiveAuthor} className="text-ink-2" />, <Time at={l.at} /></p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <Link href="/whats-new/" className="block border-t border-rule px-4 py-2.5 text-sm font-medium text-dash hover:bg-sunk/60">All recent activity</Link>
        </div>
      </section>
      <div className="space-y-8">
        {(site.newestMember || site.stats.archivePosts > 0) && (
          <section aria-labelledby="about-h" className="px-1 text-sm text-ink-2">
            <h2 id="about-h" className="mb-2 font-semibold text-ink">About this forum</h2>
            {site.newestMember && <p>Newest member: <Link className="link" href={`/u/${site.newestMember.id}/`}>{site.newestMember.name}</Link></p>}
            {site.stats.archivePosts > 0 && (
              <p className="mt-1.5">{site.stats.archivePosts.toLocaleString('en-US')} posts were imported from {site.settings.archiveSourceName ?? 'the previous forum'}, with their original authors and dates.</p>
            )}
          </section>
        )}
        {site.tags.length > 0 && (
          <section aria-labelledby="tags-h" className="px-1">
            <h2 id="tags-h" className="mb-2 text-sm font-semibold">Tags</h2>
            <ul className="flex flex-wrap gap-1.5">
              {site.tags.slice(0, 20).map((t) => (
                <li key={t.tag}><Link href={`/tags/${t.tag}/`} className="chip tap bg-sheet ring-1 ring-rule">{t.tag}</Link></li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </aside>
  )
}
