import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const html = readFileSync(join(__dirname, 'index.html'), 'utf8')

function cspDirectives(): Map<string, string[]> {
  const match = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)
  if (!match) throw new Error('index.html has no CSP meta tag')
  return new Map(
    match[1]
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter((tokens) => tokens[0])
      .map(([name, ...values]) => [name, values])
  )
}

describe('renderer Content Security Policy', () => {
  it('allows scripts only from the app itself', () => {
    const csp = cspDirectives()

    expect(csp.get('default-src')).toEqual(["'self'"])
    expect(csp.get('script-src')).toEqual(["'self'"])
    expect(csp.get('object-src')).toEqual(["'none'"])
  })

  it('comes before any script in the page', () => {
    const cspAt = html.indexOf('Content-Security-Policy')

    expect(cspAt).toBeGreaterThan(-1)
    expect(cspAt).toBeLessThan(html.indexOf('<script'))
  })
})
