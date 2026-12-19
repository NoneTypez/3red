import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../../../../', import.meta.url)
const design = readFileSync(new URL('DESIGN.md', root), 'utf8')
const css = readFileSync(new URL('src/renderer/src/styles/app.css', root), 'utf8')

/** `name: value` pairs of one top-level section of the DESIGN.md front matter. */
function section(name: string): Record<string, string> {
  const frontMatter = design.split('---')[1] ?? ''
  const block = frontMatter.split(`\n${name}:\n`)[1]?.split(/\n\S/)[0] ?? ''
  return Object.fromEntries(
    [...block.matchAll(/^ {2}([\w-]+): (.+)$/gm)].map(([, key, value]) => [key, value.trim()])
  )
}

/** Custom properties declared in the `@theme` block of app.css. */
function theme(): Record<string, string> {
  const block = css.split('@theme {')[1]?.split('\n}')[0] ?? ''
  return Object.fromEntries(
    [...block.matchAll(/^\s*(--[\w-]+\*?):\s*([^;]+);/gm)].map(([, key, value]) => [
      key,
      value.trim()
    ])
  )
}

const unquote = (value: string) => value.replace(/^"|"$/g, '')

describe('Tailwind theme', () => {
  const declared = theme()

  it('has every DESIGN.md colour, and no other colour', () => {
    const colors = section('colors')
    expect(Object.keys(colors)).toHaveLength(17)
    for (const [name, value] of Object.entries(colors)) {
      expect(declared[`--color-${name}`], name).toBe(unquote(value))
    }
    const own = Object.keys(declared).filter(
      (key) => key.startsWith('--color-') && key !== '--color-*'
    )
    expect(own.sort()).toEqual(
      Object.keys(colors)
        .map((name) => `--color-${name}`)
        .sort()
    )
    // The default Tailwind palette is switched off, so only the tokens can be used.
    expect(declared['--color-*']).toBe('initial')
  })

  it('has every DESIGN.md radius and spacing step', () => {
    for (const [name, value] of Object.entries(section('rounded'))) {
      expect(declared[`--radius-${name}`], name).toBe(unquote(value))
    }
    for (const [name, value] of Object.entries(section('spacing'))) {
      expect(declared[`--spacing-${name}`], name).toBe(unquote(value))
    }
  })

  it('has every DESIGN.md type size, line height and the system font', () => {
    const typography = section('typography')
    for (const [name, value] of Object.entries(typography)) {
      const size = value.match(/fontSize: "([^"]+)"/)?.[1]
      if (size) expect(declared[`--text-${name}`], name).toBe(size)
      const lineHeight = value.match(/lineHeight: ([\d.]+)/)?.[1]
      if (lineHeight) expect(declared[`--text-${name}--line-height`], name).toBe(lineHeight)
    }
    const family = typography.body?.match(/fontFamily: "((?:[^"\\]|\\.)+)"/)?.[1]
    expect(family).toBeDefined()
    expect(declared['--font-sans']).toBe(family?.replace(/\\"/g, '"'))
  })
})
