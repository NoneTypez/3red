import type { i18n as I18n } from 'i18next'
import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from 'zustand'
import { busy } from '../../shared/ipc'
import { type AgentStore, createAgentStore } from './agent/store'
import { ChatPanel } from './chat/ChatPanel'
import { createI18n, type Language } from './i18n'
import { LanguageSwitch } from './i18n/LanguageSwitch'
import { loadLanguage, saveLanguage } from './i18n/language'
import { AppLayout } from './layout/AppLayout'
import { ConversationList } from './layout/ConversationList'
import { notifyWaits } from './notify'
import { RightPanel } from './panel/RightPanel'
import './styles/app.css'

// One function for every render: a reference image loads once, not on each re-render (8.1).
const loadImage = (file: string) => window.threeRed.loadImage(file)

function App({ store, i18n }: { store: AgentStore; i18n: I18n }) {
  const status = useStore(store, (state) => state.status)
  const conversationId = useStore(store, (state) => state.conversationId)
  const conversations = useStore(store, (state) => state.conversations)
  const [language, setLanguage] = useState(i18n.language as Language)
  // setLanguage re-renders the tree; a new t per language also re-renders children memoised on t.
  const t = useMemo(() => i18n.getFixedT(language), [i18n, language])

  const changeLanguage = (next: Language) => {
    if (next === language) return
    saveLanguage(localStorage, next)
    void i18n.changeLanguage(next).then(() => {
      document.documentElement.lang = next
      setLanguage(next)
    })
  }

  return (
    <AppLayout
      t={t}
      // An unsaved chat is not in the list yet: its header reads New chat (design/ui-texts.md).
      title={
        conversations.find((item) => item.id === conversationId)?.title ?? t('sidebar.newChat')
      }
      sidebar={
        <>
          {/* The app name is data, not a dictionary text (design/ui-texts.md). */}
          <div className="px-sm py-xs text-brand">3red</div>
          <ConversationList
            t={t}
            conversations={conversations}
            currentId={conversationId}
            disabled={busy(status)}
            onNew={() => void store.getState().switchTo(() => window.threeRed.newConversation())}
            onOpen={(id) =>
              void store.getState().switchTo(() => window.threeRed.openConversation(id))
            }
            onDelete={(id) =>
              void store.getState().switchTo(() => window.threeRed.deleteConversation(id))
            }
          />
          <div className="mt-auto">
            <LanguageSwitch i18n={i18n} t={t} language={language} onChange={changeLanguage} />
          </div>
        </>
      }
      chat={
        <ChatPanel
          store={store}
          t={t}
          sendPrompt={(text, image) => window.threeRed.sendPrompt(text, image)}
          loadImage={loadImage}
          stopRun={async () => window.threeRed.stop()}
          sendAnswer={(id, answers) => window.threeRed.answer(id, answers)}
          confirmPrompt={(id, text) => window.threeRed.confirmPrompt(id, text)}
        />
      }
      panel={<RightPanel store={store} t={t} />}
    />
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root is missing')

const store = createAgentStore()
// Subscribed for the life of the page, so no event is missed before React mounts.
window.threeRed.onAgentEvent((event) => store.getState().apply(event))

const i18n = await createI18n(loadLanguage(localStorage, navigator.language))
document.documentElement.lang = i18n.language

notifyWaits(
  store,
  () => i18n.t,
  ({ title, body }) => {
    const notification = new Notification(title, { body })
    notification.onclick = () => window.focus()
  },
  () => document.hasFocus()
)

createRoot(root).render(
  <StrictMode>
    <App store={store} i18n={i18n} />
  </StrictMode>
)
