import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// A server module that imports a value from a 'use client' module gets a client-reference proxy,
// not the value (a number becomes a proxy and silently misbehaves). Only components may cross.
const ROOT = resolve(__dirname, '..')
const isClient = (file: string) => /^\s*['"]use client['"]/.test(readFileSync(file, 'utf8'))
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(n) ? [p] : []
})
const resolveImport = (spec: string, from: string) => {
  const base = spec.startsWith('@/') ? join(ROOT, spec.slice(2)) : spec.startsWith('.') ? resolve(from, '..', spec) : null
  if (!base) return null
  return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((e) => base + e).find(existsSync) ?? null
}

describe('server/client boundary', () => {
  it('server modules import only components from client modules', () => {
    const offenders: string[] = []
    for (const file of [...walk(join(ROOT, 'app')), ...walk(join(ROOT, 'lib/server'))]) {
      if (isClient(file)) continue
      const src = readFileSync(file, 'utf8')
      for (const m of src.matchAll(/import\s+(type\s+)?([^'"]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
        if (m[1]) continue
        const target = resolveImport(m[3], file)
        if (!target || !isClient(target)) continue
        const named = /\{([^}]*)\}/.exec(m[2])?.[1].split(',').map((x) => x.trim()).filter(Boolean) ?? []
        for (const name of named) {
          if (name.startsWith('type ')) continue
          const local = name.split(/\s+as\s+/)[0]
          if (!/^[A-Z][a-z0-9]\w*$/.test(local)) offenders.push(`${file.slice(ROOT.length + 1)}: ${local} from ${m[3]}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})
