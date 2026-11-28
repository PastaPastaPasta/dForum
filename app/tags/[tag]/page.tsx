import { archiveRef } from '@/lib/forum/model'
import { forumFile, memberNames, site } from '@/lib/server/site-data'
import { sortThreadSummaries } from '@/lib/forum/model'
import { TagThreads } from '@/components/forum/TagThreads'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'

export const dynamicParams = false
export function generateStaticParams() {
  const tags = site().tags
  return tags.length ? tags.map((t) => ({ tag: t.tag })) : [{ tag: '__none__' }]
}
export const generateMetadata = ({ params }: { params: { tag: string } }) => ({ title: `Tagged ${params.tag}`, alternates: { canonical: `/tags/${params.tag}/` } })

export default function Page({ params }: { params: { tag: string } }) {
  const s = site()
  const tagged = sortThreadSummaries(s.forums.flatMap((f) => forumFile(f.id)?.threads ?? []).filter((t) => t.tags.includes(params.tag)).map((t) => ({ ...t, sticky: false })))
  const threads = tagged.slice(0, 200)
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ href: '/', label: 'Forums' }]} />
      <div>
        <h1 className="display text-[2rem] leading-tight sm:text-[2.4rem]">Threads tagged <span className="text-dash">#{params.tag}</span></h1>
        <p className="mt-1.5 text-ink-2">{tagged.length === 1 ? '1 thread' : `${tagged.length.toLocaleString('en-US')} threads`}</p>
      </div>
      <TagThreads threads={threads} names={memberNames(threads.flatMap((t) => [t.ownerId, t.lastPostAuthorId]))} forumTitles={Object.fromEntries(s.forums.map((f) => [f.id, f.title]))} snapshotAt={s.snapshotAt} archive={archiveRef(s.settings)} />
    </div>
  )
}
