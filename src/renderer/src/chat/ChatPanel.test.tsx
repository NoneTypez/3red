import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createI18n } from '../i18n'
import en from '../i18n/en.json'
import { resetClockOf } from '../panel/limit'
import { Block, ChatView } from './ChatPanel'

const t = (await createI18n('en')).t
const noop = () => {}

function panel(state: Partial<Parameters<typeof ChatView>[0]> = {}) {
  return renderToStaticMarkup(
    <ChatView
      t={t}
      status="idle"
      lines={[]}
      stopping={false}
      onSend={noop}
      onStop={noop}
      {...state}
    />
  )
}

const agentText = (text: string) =>
  renderToStaticMarkup(
    <Block block={{ kind: 'agent', key: 'a', texts: [{ key: 't', text }], working: false }} t={t} />
  )

describe('chat messages', () => {
  it('renders agent replies as markdown: emphasis, lists and code', () => {
    const html = agentText(
      'Built **the base** and *the lid*.\n\n- Strap L\n- Strap R\n\nUse `add_box`.'
    )
    expect(html).toContain('<strong>the base</strong>')
    expect(html).toContain('<em>the lid</em>')
    expect(html).toMatch(/<ul[^>]*>\s*<li>Strap L<\/li>\s*<li>Strap R<\/li>\s*<\/ul>/)
    expect(html).toMatch(/<code[^>]*>add_box<\/code>/)
  })

  it('never renders raw HTML, images or working links from a reply', () => {
    const html = agentText(
      '<img src="https://example.com/x.png" onerror="alert(1)"> ![logo](https://example.com/l.png) [site](https://example.com)'
    )
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<a')
    expect(html).not.toContain('href')
    expect(html).toContain('site')
  })

  it("keeps the owner's message as plain text in a bubble", () => {
    const html = panel({ lines: [{ id: 1, kind: 'user', text: '**not bold**' }] })
    expect(html).toMatch(/<p data-kind="user"[^>]*>\*\*not bold\*\*<\/p>/)
  })

  it('shows the empty state and the idle composer in a new chat', () => {
    const html = panel()
    expect(html).toContain(en.chat.empty.title)
    expect(html).toContain(en.chat.empty.hint)
    expect(html).toContain(`placeholder="${en.chat.placeholder}"`)
    expect(html).toContain(en.chat.enterHint)
    expect(html).toContain(`>${en.chat.send}</button>`)
  })

  it('shows the typing indicator, the running hint and Stop during a run', () => {
    const html = panel({ status: 'running' })
    expect(html).not.toContain(en.chat.empty.title)
    expect(html).toContain(en.chat.working)
    expect(html).toContain(`placeholder="${en.chat.replyPlaceholder}"`)
    expect(html).toContain(en.chat.runningHint)
    expect(html).toContain(en.chat.stop)
    expect(html).not.toContain(`>${en.chat.send}</button>`)
  })

  it('shows the stopped and failed lines with the run time and the reason', () => {
    expect(
      renderToStaticMarkup(<Block block={{ kind: 'stopped', key: 's', runMs: 41_000 }} t={t} />)
    ).toContain('You stopped the run at 0:41. The scene is kept as it is.')
    expect(
      renderToStaticMarkup(
        <Block
          block={{ kind: 'failed', key: 'f', reason: 'Login expired.', runMs: 69_000 }}
          t={t}
        />
      )
    ).toContain(
      'The run failed at 1:09: Login expired. The scene is kept. Send a message to try again.'
    )
  })
})

describe('subscription limit (5.7)', () => {
  const resetsAt = 1797801000

  it('shows the limit line with the reset time in red with the clock icon', () => {
    const html = renderToStaticMarkup(<Block block={{ kind: 'limit', key: 'l', resetsAt }} t={t} />)
    expect(html).toMatch(/data-kind="limit" class="[^"]*text-red-text/)
    expect(html).toContain(
      '<circle cx="8" cy="8" r="6"></circle><path d="M8 4.5V8l2.5 1.5"></path>'
    )
    expect(html).toContain(t('chat.limitReached', { time: resetClockOf(resetsAt, Date.now()) }))
  })

  it('closes the composer until the reset: placeholder, opening time, Send disabled', () => {
    const html = panel({ status: 'limit', opensAt: resetsAt })
    expect(html).toContain(`placeholder="${en.chat.closedPlaceholder}"`)
    expect(html).toMatch(/<textarea[^>]* readOnly=""|<textarea[^>]* readonly=""/)
    expect(html).toContain(t('chat.opensAt', { time: resetClockOf(resetsAt, Date.now()) }))
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*>Send<\/button>/)
    expect(html).toContain('border-dashed')
    expect(html).not.toContain(en.chat.enterHint)
  })

  it('keeps the composer open without an opening time', () => {
    const html = panel({ status: 'limit' })
    expect(html).toContain(`placeholder="${en.chat.placeholder}"`)
    expect(html).not.toContain('border-dashed')
  })
})

describe('agent question card (5.4)', () => {
  const ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
  const lock = {
    question: 'What kind of lock should the chest have?',
    header: 'Lock',
    options: [
      { label: 'Simple hasp', description: 'A metal strap over the lid' },
      { label: 'Padlock', description: '' }
    ]
  }
  const question = (extra: Record<string, unknown> = {}) => ({
    id: ID,
    questions: [lock],
    index: 0,
    picks: [],
    answers: [],
    chosen: [],
    answered: false,
    afterLine: null,
    beforePrompt: false,
    ...extra
  })

  it('shows the question with numbered options and their descriptions while waiting', () => {
    const html = panel({ status: 'waiting', question: question() })
    expect(html).toContain('data-question')
    expect(html).toContain(lock.question)
    expect(html).toMatch(/<kbd[^>]*>1<\/kbd>(<[^>]*>)*Simple hasp/)
    expect(html).toMatch(/<kbd[^>]*>2<\/kbd>(<[^>]*>)*Padlock/)
    expect(html).toContain('A metal strap over the lid')
    expect(html).toContain(en.chat.waitingHint)
    expect(html).not.toContain(en.chat.runningHint)
    expect(html).not.toContain(en.chat.working)
  })

  it('shows the card where the agent asked, before the reply that came after it', () => {
    const html = panel({
      status: 'done',
      lines: [
        { id: 0, kind: 'user', text: 'Chest' },
        { id: 1, kind: 'text', text: 'Body built.' },
        { id: 2, kind: 'text', text: 'Padlock added.' }
      ],
      question: question({ answers: ['Padlock'], chosen: [[1]], answered: true, afterLine: 1 })
    })
    expect(html.indexOf('Body built.')).toBeLessThan(html.indexOf('data-question'))
    expect(html.indexOf('data-question')).toBeLessThan(html.indexOf('Padlock added.'))
  })

  it('dims and locks an unanswered card once the run stopped', () => {
    const html = panel({ status: 'stopped', question: question() })
    expect(html).toContain('opacity-60')
    expect(html).toMatch(/<fieldset disabled=""/)
  })

  it('marks the multi-choice picks as pressed', () => {
    const html = panel({
      status: 'waiting',
      question: question({ questions: [{ ...lock, multiSelect: true }], picks: [1] })
    })
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1)
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1)
  })

  it('dims an answered card, marks the picked option and disables its buttons', () => {
    const html = panel({
      status: 'running',
      question: question({ answers: ['Padlock'], chosen: [[1]], answered: true })
    })
    expect(html).toContain('opacity-60')
    // A disabled fieldset disables every option button in it.
    expect(html).toMatch(/<fieldset disabled=""/)
    expect(html).toMatch(/aria-pressed="true"[^>]*>.*?Padlock/)
  })
})

describe('prompt card in the chat (6.2)', () => {
  const user = { id: 1, kind: 'user', text: 'Make a chest' } as const
  const promptCard = {
    id: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
    prompt: '## Goal\nA chest',
    assumptions: '',
    afterLine: 1,
    confirmed: false
  }

  it('shows the preparing line, its hint and Stop while the prompt is formatted', () => {
    const html = panel({ status: 'formatting', lines: [user] })
    expect(html).toContain(en.chat.preparing)
    expect(html).not.toContain(en.chat.working)
    expect(html).toContain(en.chat.preparingHint)
    expect(html).toContain(`${en.chat.stop}</button>`)
    expect(html.indexOf('Make a chest')).toBeLessThan(html.indexOf(en.chat.preparing))
  })

  it('shows the card after the request, the confirm hint and Stop', () => {
    const html = panel({ status: 'confirm', lines: [user], promptCard })
    expect(html).toContain('data-prompt-card')
    expect(html.indexOf('Make a chest')).toBeLessThan(html.indexOf('data-prompt-card'))
    expect(html).toContain(en.chat.confirmHint)
    expect(html).toContain(`${en.chat.stop}</button>`)
    expect(html).not.toContain(en.chat.preparing)
  })

  it("shows a past request's prompt as a dimmed card between the request and the reply (6.4)", () => {
    const html = panel({
      lines: [
        { ...user, prompt: '## Goal\nA stored chest' },
        { id: 2, kind: 'text', text: 'Built.' }
      ]
    })
    expect(html).toContain('A stored chest')
    expect(html).toContain('opacity-60')
    expect(html).not.toContain(`${en.prompt.confirm}`)
    expect(html.indexOf('Make a chest')).toBeLessThan(html.indexOf('data-prompt-card'))
    expect(html.indexOf('data-prompt-card')).toBeLessThan(html.indexOf('Built.'))
  })

  it('keeps a confirmed card above the run that follows it', () => {
    const html = panel({
      status: 'running',
      lines: [user, { id: 2, kind: 'text', text: 'Building.' }],
      promptCard: { ...promptCard, confirmed: true }
    })
    expect(html.indexOf('data-prompt-card')).toBeLessThan(html.indexOf('Building.'))
    expect(html).toContain(en.chat.working)
  })
})

describe('reference images (8.1)', () => {
  const user = (image?: { url: string }) =>
    renderToStaticMarkup(
      <Block block={{ kind: 'user', key: 'u', text: 'like this', image }} t={t} />
    )

  it('shows a sent image above the bubble with its alt text', () => {
    const html = user({ url: 'blob:x' })
    expect(html).toContain(`<img src="blob:x" alt="${en.chat.imageAlt}"`)
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('data-kind="user"'))
  })

  it('keeps a message without an image a plain bubble', () => {
    expect(user()).toMatch(/^<p data-kind="user"/)
  })
})
