import { site, memberNames, liveContext } from '@/lib/server/site-data'
import { ForumIndex } from '@/components/forum/ForumIndex'
import { HomeSidebar } from '@/components/forum/HomeSidebar'
import { HomeMasthead } from '@/components/forum/HomeMasthead'

export default function Home() {
  const s = site()
  const ids = [...s.forums.map((f) => f.lastPost?.authorId), ...s.latestPosts.map((p) => p.authorId)].filter((x): x is string => !!x)
  const names = memberNames(ids)
  return (
    <>
      <HomeMasthead name={s.settings.name || 'dForum'} tagline={s.settings.tagline} announcement={s.settings.announcement} stats={s.stats} snapshotAt={s.snapshotAt} />
      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <ForumIndex categories={s.categories} forums={s.forums} names={names} ctx={liveContext()} />
        <HomeSidebar site={{ ...s, forums: [], categories: [] }} names={names} ctx={liveContext()} />
      </div>
    </>
  )
}
