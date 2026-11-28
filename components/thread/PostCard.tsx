'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Check, Flag, Link2, MessageSquareQuote, Pencil, Shield, Trash2, EyeOff, History } from 'lucide-react'
import type { MemberView, RawDoc, ReactionCounts } from '@/lib/forum/types'
import { archiveAuthor, effectiveAt, isEdited, isHidden, isRetracted, num, postBody } from '@/lib/forum/model'
import { REPORT_REASONS } from '@/lib/forum/actions'
import { Avatar } from '@/components/ui/Avatar'
import { Markdown } from '@/components/ui/Markdown'
import { Time } from '@/components/ui/Time'
import { Composer } from './Composer'
import { Reactions } from './Reactions'

export interface PostActions {
  canWrite: boolean
  /** Reporting stays open in locked threads: abuse is often why a thread was locked. */
  canReport: boolean
  /** The signed-in member is the owner or a moderator. */
  staff: boolean
  busy: string | null
  onQuote(post: RawDoc, name: string): void
  onEdit(post: RawDoc, body: string): Promise<boolean>
  onRetract(post: RawDoc): void
  onReact(post: RawDoc, kind: number): void
  onReport(post: RawDoc, reason: number, note: string): Promise<boolean>
}

/** "https://host/" for a source URL, or undefined when it doesn't parse (owner-set, so be lenient). */
function originOf(url: string): string | undefined {
  try { return new URL(url).origin + '/' } catch { return undefined }
}

const joinedFmt = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

export function PostCard({ post, n, threadId, name, member, role, archive, sourceUrl, importedThread, reactions, mine, me, actions }: {
  post: RawDoc
  n: number
  threadId: string
  name: string
  member?: MemberView
  role?: string
  archive?: import('@/lib/forum/model').ArchiveRef
  sourceUrl?: string
  /** The whole thread is imported (its banner says so), so posts don't repeat it. */
  importedThread?: boolean
  reactions: ReactionCounts
  mine: number
  me: string | null
  actions: PostActions
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [reporting, setReporting] = useState(false)
  const [reason, setReason] = useState<number>(1)
  const [note, setNote] = useState('')
  const [reported, setReported] = useState(false)
  const [copied, setCopied] = useState(false)
  const imported = archiveAuthor(post, archive)
  const displayName = imported ?? name
  const hidden = isHidden(post)
  const retracted = isRetracted(post)
  const visible = !hidden && !retracted
  const own = me === post.ownerId && !imported
  const busy = actions.busy === post.id
  const at = effectiveAt(post, archive)
  const origPostId = imported && num(post, 'origId') ? Math.floor((num(post, 'origId') as number) / 100) : undefined

  return (
    <article id={`post-${post.id}`} aria-label={`Post #${n} by ${displayName}`}
      className="grid scroll-mt-24 grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3.5 px-4 py-5 sm:gap-x-4 sm:px-6">
      <h2 id={`h-${post.id}`} className="sr-only">Post #{n} by {displayName}</h2>
      <div data-pagefind-ignore className="pt-0.5">
        {imported ? (
          <Avatar seed={post.ownerId + imported} name={displayName} size={44} archive />
        ) : (
          <Link href={`/u/${post.ownerId}/`} tabIndex={-1} aria-hidden><Avatar seed={post.ownerId} name={displayName} src={member?.avatarUrl} size={44} /></Link>
        )}
      </div>
      <div className="min-w-0 max-sm:contents sm:flex sm:flex-col">
        <header data-pagefind-ignore className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5 self-center text-sm sm:self-auto">
          {imported ? (
            <p id={`post-${post.id}-author`} className="max-w-full truncate font-semibold text-ink">{imported}</p>
          ) : (
            <Link id={`post-${post.id}-author`} href={`/u/${post.ownerId}/`} className="max-w-full truncate font-semibold text-ink hover:text-dash">{displayName}</Link>
          )}
          {imported ? (
            !importedThread && <span className="rounded-full bg-archive-wash px-2 text-xs font-medium leading-5 text-archive">Imported</span>
          ) : (role || member?.title) ? (
            <span className="rounded-full bg-brand/15 px-2 text-xs font-semibold leading-5 text-dash">{role ?? member?.title}</span>
          ) : null}
          {member && !imported && (
            <span className="hidden text-xs text-ink-2 sm:inline">Joined {joinedFmt.format(member.joinedAt)}, {member.posts.toLocaleString('en-US')} {member.posts === 1 ? 'post' : 'posts'}</span>
          )}
          <span className="flex items-center gap-2.5 text-ink-2 sm:ml-auto">
            <Time at={at} />
            {imported && sourceUrl && origPostId && (
              <a className="tap text-xs underline decoration-ink-2/50 underline-offset-2 hover:text-dash" href={`${sourceUrl.replace(/\/?$/, '/')}posts/${origPostId}/`} rel="nofollow noopener" aria-label={`Original post by ${imported}`}>Original</a>
            )}
            {isEdited(post) && !retracted && !imported && <span className="flex items-center gap-1" title={`Edited ${new Date(post.updatedAt).toUTCString()}`}><History aria-hidden className="h-3.5 w-3.5" />Edited</span>}
            {/* The post number is the permalink; clicking it also copies the link. */}
            <a href={`/t/${threadId}/#post-${post.id}`} className="tap inline-flex items-center gap-1 rounded px-1 tabnum hover:text-dash"
              aria-label={copied ? `Link to post #${n} copied` : `Post #${n}: copy link`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
                e.preventDefault()
                history.replaceState(null, '', `#post-${post.id}`)
                void navigator.clipboard?.writeText(`${location.origin}/t/${threadId}/#post-${post.id}`).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
              }}>
              {copied ? <><Check aria-hidden className="h-3.5 w-3.5 text-live" /><span aria-hidden>Copied</span></> : <><Link2 aria-hidden className="h-3.5 w-3.5" />#{n}</>}
            </a>
          </span>
          <span className="sr-only" role="status">{copied ? 'Link copied' : ''}</span>
        </header>

        <div className="mt-3 flex-1 max-sm:col-span-2 sm:mt-2">
          {hidden ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><EyeOff aria-hidden className="h-4 w-4" />Hidden by a moderator.</p>
          ) : retracted ? (
            <p className="flex items-center gap-2 text-sm text-ink-2"><Trash2 aria-hidden className="h-4 w-4" />Deleted by its author.</p>
          ) : editing ? (
            <Composer value={draft} onChange={setDraft} busy={busy} submitLabel="Save changes" label="Edit post" autoFocus
              onCancel={() => setEditing(false)}
              onSubmit={async () => { if (await actions.onEdit(post, draft)) setEditing(false) }} />
          ) : (
            <Markdown source={postBody(post)} attachmentsFrom={imported && sourceUrl ? originOf(sourceUrl) : undefined} />
          )}
          {member?.signature && !hidden && !retracted && !editing && (
            <div className="mt-4 max-w-[70ch] border-t border-rule pt-2 text-sm text-ink-2"><Markdown source={member.signature} className="post-body !text-sm" /></div>
          )}
        </div>
        {/* No footer when there is nothing to do or show (logged-out readers of unreacted posts). */}
        {!editing && ((visible && (actions.canWrite || actions.canReport || Object.values(reactions).some((c) => c > 0))) || actions.staff) && (
          <footer data-pagefind-ignore className="-ml-2 mt-3 flex flex-wrap items-center gap-1 max-sm:col-span-2">
            {visible && <Reactions counts={reactions} mine={mine} canReact={actions.canWrite && !own} busy={busy} onReact={(k) => actions.onReact(post, k)} />}
            <div className="ml-auto flex flex-wrap items-center">
              {visible && <>
              {actions.canWrite && (
                <button type="button" className="btn-ghost text-sm" onClick={() => actions.onQuote(post, displayName)}>
                  <MessageSquareQuote aria-hidden className="h-4 w-4" />Quote
                </button>
              )}
              {own && actions.canWrite && (
                <>
                  <button type="button" className="btn-ghost text-sm" disabled={busy} onClick={() => { setDraft(postBody(post)); setEditing(true) }}><Pencil aria-hidden className="h-4 w-4" />Edit</button>
                  <button type="button" className="btn-ghost text-sm" disabled={busy}
                    onClick={() => { if (confirm('Delete this post? Its text is removed for everyone. A placeholder stays so the thread numbering is kept.')) actions.onRetract(post) }}>
                    <Trash2 aria-hidden className="h-4 w-4" />Delete
                  </button>
                </>
              )}
              {actions.canReport && !own && (
                <button type="button" className="btn-ghost text-sm" aria-expanded={reporting} disabled={reported} onClick={() => setReporting((r) => !r)}>
                  <Flag aria-hidden className="h-4 w-4" />{reported ? 'Reported' : 'Report'}
                </button>
              )}
            </>}
              {actions.staff && (
                <Link prefetch={false} href={`/moderation/?ref=${encodeURIComponent(`/t/${threadId}/#post-${post.id}`)}`} className="btn-ghost text-sm">
                  <Shield aria-hidden className="h-4 w-4" />Moderate
                </Link>
              )}
            </div>
          </footer>
        )}
        {reporting && (
          <form className="mt-3 space-y-2 rounded-lg bg-sunk/60 px-4 py-3 text-sm max-sm:col-span-2" onSubmit={async (e) => {
            e.preventDefault()
            if (await actions.onReport(post, reason, note)) { setReporting(false); setReported(true) }
          }}>
            <p className="font-medium">Report this post to the moderators</p>
            <p className="text-ink-2">Reports are stored on Dash Platform and are public, including who filed them.</p>
            <select className="field" value={reason} onChange={(e) => setReason(Number(e.target.value))} aria-label="Reason">
              {REPORT_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <input className="field" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add details (optional)" aria-label="Details" />
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send report'}</button>
              <button type="button" className="btn btn-quiet" onClick={() => setReporting(false)}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </article>
  )
}
