// Task 6.1: byte-prompt hands over its prompt as one block fenced with four backticks, then a line or
// two of assumptions; the app keeps both and drops nothing else.

export type Formatted =
  { kind: 'prompt'; prompt: string; assumptions: string } | { kind: 'noPrompt'; text: string }

/** The prompt block of byte-prompt's answer; `noPrompt` when there is none (e.g. it asked a question). */
export function extractPrompt(text: string): Formatted {
  const lines = text.split('\n')
  const open = lines.findIndex((line) => /^````[\w-]*\s*$/.test(line))
  // Four backticks close only the outer block: inner code blocks use three.
  const close = open < 0 ? -1 : lines.findIndex((line, i) => i > open && line.trim() === '````')
  if (close < 0) return { kind: 'noPrompt', text: text.trim() }
  return {
    kind: 'prompt',
    prompt: lines
      .slice(open + 1, close)
      .join('\n')
      .trim(),
    assumptions: lines
      .slice(close + 1)
      .join('\n')
      .trim()
  }
}
