import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createI18n } from '../i18n'
import en from '../i18n/en.json'
import { ConversationListView, deleteClick } from './ConversationList'

const t = (await createI18n('en')).t
const noop = () => {}
const A = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
const B = '7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f'

function list(props: Partial<Parameters<typeof ConversationListView>[0]> = {}) {
  return renderToStaticMarkup(
    <ConversationListView
      t={t}
      conversations={[
        { id: A, title: 'Chest', updatedAt: '2026-12-23T10:00:00.000Z' },
        { id: B, title: 'Table', updatedAt: '2026-12-22T10:00:00.000Z' }
      ]}
      currentId={A}
      disabled={false}
      onNew={noop}
      onOpen={noop}
      onDelete={noop}
      armedId={null}
      onArm={noop}
      {...props}
    />
  )
}

describe('chat list delete (12.1)', () => {
  it('gives every row a trash button, shown on hover or focus', () => {
    const html = list()
    expect(html.match(new RegExp(`aria-label="${en.sidebar.delete}"`, 'g'))).toHaveLength(2)
    expect(html).toContain(`title="${en.sidebar.delete}"`)
    expect(html).toMatch(/opacity-0 [^"]*group-hover:opacity-100/)
    expect(html).not.toContain(en.sidebar.deleteConfirm)
  })

  it('shows the armed row as "Delete?" in red, the others unchanged', () => {
    const html = list({ armedId: B })
    const [, chest, table] = html.split('<li')
    expect(chest).toContain(`aria-label="${en.sidebar.delete}"`)
    const confirm = en.sidebar.deleteConfirm
    expect(table).toContain(`aria-label="${confirm}"`)
    expect(table).toMatch(/text-red-text[^>]*>Delete\?</)
  })

  it('has no delete while switching is off, even for an armed row', () => {
    const html = list({ disabled: true, armedId: A })
    expect(html).not.toContain(en.sidebar.delete)
    expect(html).not.toContain(en.sidebar.deleteConfirm)
  })

  it('arms on the first click and deletes on the second', () => {
    const onArm = vi.fn()
    const onDelete = vi.fn()
    deleteClick(A, false, onArm, onDelete)
    expect(onArm).toHaveBeenLastCalledWith(A)
    expect(onDelete).not.toHaveBeenCalled()
    deleteClick(A, true, onArm, onDelete)
    expect(onArm).toHaveBeenLastCalledWith(null)
    expect(onDelete).toHaveBeenCalledWith(A)
  })
})
