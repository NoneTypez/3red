import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../../../../', import.meta.url)
const design = readFileSync(new URL('DESIGN.md', root), 'utf8')
const css = readFileSync(new URL('src/renderer/src/styles/app.css', root), 'utf8')

/** `name: value` pairs of one top-level section of the DESIGN.md front matter; throws if it is gone. */
function section(name: string): Record<string, string> {
  const frontMatter = design.split(/^---$/m)[1] ?? ''
  const block = frontMatter.split(`\n${name}:\n`)[1]?.split(/\n\S/)[0]
  if (block === undefined) throw new Error(`DESIGN.md front matter has no "${name}:" section`)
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

/** The declared keys of one namespace, the `*` reset left out. */
const own = (declared: Record<string, string>, prefix: string) =>
  Object.keys(declared)
    .filter((key) => key.startsWith(prefix) && !key.endsWith('*'))
    .sort()

/** One field of a typography entry, quoted or not, e.g. fontSize: "14px"; undefined if missing. */
function field(entry: string, name: string): string | undefined {
  return entry.match(new RegExp(`${name}: "?([^",}]+)"?`))?.[1]?.trim()
}

const unquote = (value: string) => value.replace(/^"|"$/g, '')

/** DESIGN.md token names that Tailwind already uses for something else, and the name used here. */
const RENAMED_RADIUS: Record<string, string> = { r: 'card' }

describe('Tailwind theme', () => {
  const declared = theme()

  it('has every DESIGN.md colour, and no other colour', () => {
    const colors = section('colors')
    expect(Object.keys(colors)).toHaveLength(17)
    for (const [name, value] of Object.entries(colors)) {
      expect(declared[`--color-${name}`], name).toBe(unquote(value))
    }
    expect(own(declared, '--color-')).toEqual(
      Object.keys(colors)
        .map((name) => `--color-${name}`)
        .sort()
    )
    // The default Tailwind palette is switched off, so only the tokens can be used.
    expect(declared['--color-*']).toBe('initial')
  })

  it('has every DESIGN.md radius, and no other', () => {
    const rounded = section('rounded')
    expect(Object.keys(rounded)).toHaveLength(8)
    const expected = Object.entries(rounded).map(([name, value]) => {
      const key = `--radius-${RENAMED_RADIUS[name] ?? name}`
      expect(declared[key], name).toBe(unquote(value))
      return key
    })
    expect(own(declared, '--radius-')).toEqual(expected.sort())
  })

  it('has every DESIGN.md spacing step, and no other, with container sizes off', () => {
    const spacing = section('spacing')
    expect(Object.keys(spacing)).toHaveLength(8)
    for (const [name, value] of Object.entries(spacing)) {
      expect(declared[`--spacing-${name}`], name).toBe(unquote(value))
    }
    expect(own(declared, '--spacing-')).toEqual(
      Object.keys(spacing)
        .map((name) => `--spacing-${name}`)
        .sort()
    )
    expect(declared['--container-*']).toBe('initial')
  })

  it('has every DESIGN.md type size with its weight, line height and letter spacing, and the system and brand fonts', () => {
    const typography = section('typography')
    expect(Object.keys(typography)).toHaveLength(8)
    const expected: string[] = []
    for (const [name, entry] of Object.entries(typography)) {
      const size = field(entry, 'fontSize')
      if (size === undefined) continue
      expected.push(`--text-${name}`)
      expect(declared[`--text-${name}`], name).toBe(size)
      const weight = field(entry, 'fontWeight')
      expect(weight, `${name} weight`).toBeDefined()
      expected.push(`--text-${name}--font-weight`)
      expect(declared[`--text-${name}--font-weight`], name).toBe(weight)
      for (const [key, css] of [
        ['lineHeight', 'line-height'],
        ['letterSpacing', 'letter-spacing']
      ]) {
        const value = field(entry, key)
        if (value === undefined) continue
        expected.push(`--text-${name}--${css}`)
        expect(declared[`--text-${name}--${css}`], `${name} ${css}`).toBe(value)
      }
    }
    // Seven sizes in DESIGN.md (figures has only a font feature); a format change must not empty this.
    expect(expected.filter((key) => !key.includes('--', 2))).toHaveLength(7)
    expect(own(declared, '--text-')).toEqual(expected.sort())
    const family = typography.body?.match(/fontFamily: "((?:[^"\\]|\\.)+)"/)?.[1]
    expect(family).toBeDefined()
    expect(declared['--font-sans']).toBe(family?.replace(/\\"/g, '"'))
    const brand = typography.brand?.match(/fontFamily: "((?:[^"\\]|\\.)+)"/)?.[1]
    expect(brand).toBeDefined()
    expect(declared['--font-brand']).toBe(brand?.replace(/\\"/g, '"'))
  })
})

describe('3D view colours', () => {
  it('are DESIGN.md tones: viewport background, surface grid, hairline centre lines', async () => {
    const { sceneColors } = await import('../scene/view')
    const colors = section('colors')
    expect(sceneColors).toEqual({
      background: unquote(colors.viewport ?? ''),
      gridCenterLine: unquote(colors.hairline ?? ''),
      gridLine: unquote(colors.surface ?? '')
    })
  })
})

describe('3D outline', () => {
  it('the selection outline is the indigo token', async () => {
    const { outlineColor } = await import('../scene/outline')
    expect(outlineColor).toBe(unquote(section('colors').indigo ?? ''))
  })
})

describe('3D motion', () => {
  it('durations are the DESIGN.md motion tokens', async () => {
    const { sceneMotion } = await import('../scene/motion')
    const motion = section('motion')
    const ms = (key: string) => Number(unquote(motion[key] ?? '').replace(/ms$/, ''))
    expect(Object.keys(motion).sort()).toEqual([
      'scene-enter',
      'scene-exit',
      'scene-glow',
      'scene-move'
    ])
    expect(sceneMotion).toEqual({
      enter: ms('scene-enter'),
      exit: ms('scene-exit'),
      move: ms('scene-move'),
      glow: ms('scene-glow')
    })
  })

  it('the glow is the indigo token', async () => {
    const { sceneGlow } = await import('../scene/motion')
    expect(sceneGlow.color).toBe(unquote(section('colors').indigo ?? ''))
  })
})
