'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { Bell, Eye, LogOut, Menu, PenSquare, Search, Settings, Shield, User, X } from 'lucide-react'
import { useSession } from '@/lib/session'
import { LOGIN_AVAILABLE } from '@/lib/host'
import { getRoster } from '@/lib/services/moderation-service'
import { Avatar } from '@/components/ui/Avatar'
import { ThemeToggle } from './ThemeToggle'
import { useUnreadAlerts } from '@/lib/live/alerts'
import { useProfileNames } from '@/lib/use-profiles'
import { memberLabel } from '@/lib/forum/model'
import { useWatches } from '@/lib/watch'

const NAV = [
  { href: '/', label: 'Forums', match: (p: string) => p === '/' || p.startsWith('/f/') || p.startsWith('/t/') },
  { href: '/whats-new/', label: "What's new", match: (p: string) => p.startsWith('/whats-new') },
  { href: '/members/', label: 'Members', match: (p: string) => p.startsWith('/members') || p.startsWith('/u/') },
]

export function Header({ siteName }: { siteName: string }) {
  const { session, ready, signOut } = useSession()
  const pathname = usePathname() || '/'
  const [isModerator, setIsModerator] = useState(false)
  const [menu, setMenu] = useState(false)
  const [mobile, setMobile] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const unread = useUnreadAlerts(session?.identityId ?? null)

  useEffect(() => { setMenu(false); setMobile(false) }, [pathname])
  useEffect(() => {
    const id = session?.identityId
    if (!id) { setIsModerator(false); return }
    let live = true
    getRoster().then((r) => live && setIsModerator(!!r && (r.ownerId === id || r.appointed.includes(id)))).catch(() => undefined)
    return () => { live = false }
  }, [session?.identityId])
  useEffect(() => {
    if (!mobile) return
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobile(false) }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [mobile])
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [menu])

  const profileNames = useProfileNames(session ? [session.identityId] : [])
  const onSearch = pathname.startsWith('/search')
  // Watching works without logging in, so the list gets a nav link once it has threads.
  const watchCount = Object.keys(useWatches()).length
  const nav = watchCount
    ? [...NAV, { href: '/watched/', label: 'Watched', match: (p: string) => p.startsWith('/watched') }]
    : NAV
  const name = session ? profileNames[session.identityId] || memberLabel(session.identityId) : ''
  return (
    <header className="night sticky top-0 z-40 bg-night text-night-ink">
      <div className="mx-auto flex h-16 max-w-page items-center gap-2 px-4 sm:gap-3">
        <button type="button" className="btn-night lg:hidden" aria-label={mobile ? 'Close menu' : 'Open menu'} aria-expanded={mobile} onClick={() => setMobile((m) => !m)}>
          {mobile ? <X aria-hidden className="h-5 w-5" /> : <Menu aria-hidden className="h-5 w-5" />}
        </button>
        <Link href="/" className="flex min-w-0 shrink items-center gap-2.5 self-stretch" aria-label={`${siteName} home`}>
          <svg aria-hidden viewBox="0 0 32 22" className="h-5 w-auto shrink-0 fill-brand"><path d="M6.2 0h14.4c6 0 9.6 3.9 8.4 9.4l-.9 3.9C27 18.8 22.6 22 17.6 22H.6l1.5-6.4h14c1.8 0 3-.9 3.4-2.5l.8-3.6c.4-1.7-.5-2.7-2.3-2.7H4.7z M2.6 8.2h11.1l-1.2 5.2H1.4z" /></svg>
          <span className="display truncate text-[1.3rem] leading-none text-night-ink">{siteName}</span>
        </Link>
        <nav aria-label="Main" className="ml-6 hidden h-16 items-stretch gap-1 lg:flex">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={n.match(pathname) ? 'page' : undefined}
              className={`flex items-center whitespace-nowrap border-b-2 px-3 pt-0.5 text-sm font-medium ${n.match(pathname) ? 'border-brand text-night-ink' : 'border-transparent text-night-ink-2 hover:text-night-ink'}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        {!onSearch && (
          <form action="/search/" method="get" role="search" className="ml-auto hidden max-w-xs flex-1 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.07] px-3 focus-within:border-brand focus-within:bg-white/10 focus-within:ring-2 focus-within:ring-brand/60 sm:flex">
            <Search aria-hidden className="h-4 w-4 text-night-ink-2" />
            <input name="q" type="search" placeholder="Search threads and posts" aria-label="Search the forum" className="h-10 min-w-0 flex-1 bg-transparent text-sm text-night-ink outline-none placeholder:!text-night-ink-2 focus-visible:outline-none" />
          </form>
        )}
        <div className={`ml-auto flex items-center gap-1 ${onSearch ? '' : 'sm:ml-0'}`}>
          {!onSearch && <Link href="/search/" className="btn-night sm:hidden" aria-label="Search"><Search aria-hidden className="h-5 w-5" /></Link>}
          <span className="hidden sm:contents"><ThemeToggle className="btn-night" /></span>
          {!ready ? (
            <span className="h-10 w-28 animate-pulse rounded-lg bg-white/10" aria-hidden />
          ) : session ? (
            <>
              <Link href="/alerts/" className="btn-night relative" aria-label={unread ? `Alerts, ${unread} new` : 'Alerts'}>
                <Bell aria-hidden className="h-5 w-5" />
                {unread > 0 && <span aria-hidden className="absolute right-0.5 top-0.5 min-w-[1.1rem] rounded-full bg-danger px-1 text-center text-[0.65rem] font-bold leading-[1.1rem] text-danger-ink tabnum">{unread > 9 ? '9+' : unread}</span>}
              </Link>
              <Link href="/new/" className="btn btn-primary ml-1 hidden sm:inline-flex"><PenSquare aria-hidden className="h-4 w-4" />New thread</Link>
              <div className="relative" ref={menuRef}>
                <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={`Account menu for ${name}`}
                  className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-white/10">
                  <Avatar seed={session.identityId} name={name} size={30} />
                </button>
                {menu && (
                  <div className="panel absolute right-0 top-full mt-2 w-56 overflow-hidden py-1 text-ink shadow-lg">
                    <p className="truncate px-3 py-2 text-sm font-semibold">{name}</p>
                    <Link href={`/u/${session.identityId}/`} className="flex items-center gap-2 px-3 py-2.5 text-sm hover:bg-sunk"><User aria-hidden className="h-4 w-4 text-ink-2" />Your profile</Link>
                    <Link href="/watched/" className="flex items-center gap-2 px-3 py-2.5 text-sm hover:bg-sunk"><Eye aria-hidden className="h-4 w-4 text-ink-2" />Watched threads</Link>
                    <Link href="/settings/" className="flex items-center gap-2 px-3 py-2.5 text-sm hover:bg-sunk"><Settings aria-hidden className="h-4 w-4 text-ink-2" />Settings</Link>
                    {isModerator && <Link href="/moderation/" className="flex items-center gap-2 px-3 py-2.5 text-sm text-dash hover:bg-sunk"><Shield aria-hidden className="h-4 w-4" />Moderation</Link>}
                    <button type="button" onClick={() => { setMenu(false); void signOut() }} className="flex w-full items-center gap-2 border-t border-rule px-3 py-2.5 text-left text-sm hover:bg-sunk">
                      <LogOut aria-hidden className="h-4 w-4 text-ink-2" />Log out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : LOGIN_AVAILABLE && !pathname.startsWith('/login') ? (
            <Link href={`/login/?next=${encodeURIComponent(pathname)}`} className="btn btn-primary ml-1"><span className="sm:hidden">Log in</span><span className="hidden sm:inline">Log in with Dash</span></Link>
          ) : null}
        </div>
      </div>
      {mobile && (
        <nav aria-label="Main" className="border-t border-white/10 px-4 py-2 lg:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={n.match(pathname) ? 'page' : undefined} className="block rounded-lg px-2 py-2.5 text-sm font-medium text-night-ink-2 hover:bg-white/10 hover:text-night-ink aria-[current=page]:bg-white/10 aria-[current=page]:text-night-ink">{n.label}</Link>
          ))}
          {session && <Link href="/new/" className="block rounded-lg px-2 py-2.5 text-sm font-medium text-brand hover:bg-white/10">New thread</Link>}
          <div className="mt-1 flex items-center justify-between border-t border-white/10 pl-2 pt-2 text-sm text-night-ink-2 sm:hidden">Theme<ThemeToggle className="btn-night" /></div>
        </nav>
      )}
    </header>
  )
}
