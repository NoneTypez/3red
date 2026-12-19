import type { ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'

/**
 * Elements an agent reply may render. Raw HTML in the text is never rendered (react-markdown's
 * default), images are dropped (a remote URL would load from the network), and links show as plain
 * text: a click must not navigate the app window away.
 */
const allowedElements = [
  'p',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'ul',
  'ol',
  'li',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'br',
  'a'
]

/** A heading inside a reply: Body size at weight 600 (DESIGN.md has no larger type in messages). */
const heading = ({ children }: { children?: ReactNode }) => (
  <p className="font-semibold">{children}</p>
)

/** Body type in the text colour; inline code and code blocks on Surface Raised, no mono face. */
const components: Components = {
  p: ({ children }) => <p>{children}</p>,
  ul: ({ children }) => <ul className="flex list-disc flex-col gap-xs pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="flex list-decimal flex-col gap-xs pl-5">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-hairline pl-3 text-text-muted">{children}</blockquote>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto whitespace-pre-wrap rounded-tag bg-surface-raised px-3 py-2">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="rounded-tag bg-surface-raised px-1 [pre_&]:bg-transparent [pre_&]:px-0">
      {children}
    </code>
  ),
  a: ({ children }) => <span className="underline">{children}</span>,
  hr: () => <hr className="border-hairline" />,
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading
}

/** An agent reply as markdown: paragraphs, emphasis, lists, quotes and code. */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-row-gap break-words">
      <ReactMarkdown allowedElements={allowedElements} unwrapDisallowed components={components}>
        {text}
      </ReactMarkdown>
    </div>
  )
}
