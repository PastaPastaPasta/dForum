'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

type Theme = 'light' | 'dark'

function current(): Theme {
  const set = document.documentElement.dataset.theme
  if (set === 'light' || set === 'dark') return set
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeToggle({ className = 'btn-ghost' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null)
  // The header and the phone menu each hold a toggle: both follow every change.
  useEffect(() => {
    const sync = () => setTheme(current())
    sync()
    window.addEventListener('dforum:theme', sync)
    return () => window.removeEventListener('dforum:theme', sync)
  }, [])
  const next: Theme = theme === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className={className} aria-label={`Switch to ${next} theme`} onClick={() => {
      const to: Theme = current() === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = to
      try { localStorage.setItem('dforum:theme', to) } catch { /* storage blocked */ }
      window.dispatchEvent(new Event('dforum:theme'))
    }}>
      {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  )
}
