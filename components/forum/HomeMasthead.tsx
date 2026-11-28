'use client'

import { useLive } from '@/lib/live/overlay'
import { Markdown } from '@/components/ui/Markdown'

const count = new Intl.NumberFormat('en-US')

export function HomeMasthead({ name, tagline, announcement, stats, snapshotAt }: {
  name: string
  tagline?: string
  announcement?: string
  stats: { threads: number; posts: number; members: number }
  snapshotAt: number
}) {
  const live = useLive(snapshotAt)
  return (
    <section aria-labelledby="site-title" className="night bleed -mt-6 mb-9 bg-night pb-8 pt-7 text-night-ink [--bleed:rgb(var(--night))] sm:pb-11 sm:pt-10">
      <div className="grid gap-5 sm:gap-7 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-end">
        <div className="min-w-0">
          <h1 id="site-title" className="display text-[2.6rem] leading-[0.95] sm:text-[3.6rem]">{name}</h1>
          {tagline && <p className="mt-3 max-w-xl text-lg text-night-ink-2">{tagline}</p>}
          <p className="mt-4 flex flex-wrap sm:mt-5 items-center gap-x-5 gap-y-2 text-sm text-night-ink-2">
            <span><strong className="font-semibold text-night-ink tabnum">{count.format(stats.threads)}</strong> threads</span>
            <span><strong className="font-semibold text-night-ink tabnum">{count.format(stats.posts)}</strong> posts</span>
            <LiveStatus status={live.status} truncated={live.truncated} />
          </p>
        </div>
        {announcement && (
          <div role="note" className="rounded-xl bg-night-2 p-4 text-[0.95rem] sm:p-5 text-night-ink-2 [&_a]:text-night-ink [&_strong]:text-night-ink">
            <Markdown source={announcement} className="post-body !max-w-none !text-[0.95rem] !leading-relaxed" />
          </div>
        )}
      </div>
    </section>
  )
}

function LiveStatus({ status, truncated }: { status: string; truncated: boolean }) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] px-2.5 py-1 text-night-ink">
        <span aria-hidden className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#3ccd91] opacity-60 motion-reduce:hidden" /><span className="relative h-2 w-2 rounded-full bg-[#3ccd91]" /></span>
        {truncated ? 'Catching up with Dash Platform' : 'Live from Dash Platform'}
      </span>
    )
  }
  if (status === 'offline') return <span className="rounded-full bg-white/[0.07] px-2.5 py-1">Offline: showing the last index</span>
  return <span className="rounded-full bg-white/[0.07] px-2.5 py-1">Connecting to Dash Platform…</span>
}
