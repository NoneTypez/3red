import type { i18n as I18n } from 'i18next'
import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from 'zustand'
import { type AgentStore, createAgentStore } from './agent/store'
import { ChatPanel } from './chat/ChatPanel'
import { createI18n, type Language } from './i18n'
import { LanguageSwitch } from './i18n/LanguageSwitch'
import { loadLanguage, saveLanguage } from './i18n/language'
import { AppLayout } from './layout/AppLayout'
import { ConversationList } from './layout/ConversationList'
import { SceneView } from './scene/SceneView'
import './styles/app.css'

function App({ store, i18n }: { store: AgentStore; i18n: I18n }) {
  const scene = useStore(store, (state) => state.scene)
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
            disabled={status === 'running'}
            onNew={() => void store.getState().switchTo(() => window.threeRed.newConversation())}
            onOpen={(id) =>
              void store.getState().switchTo(() => window.threeRed.openConversation(id))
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
          sendPrompt={(text) => window.threeRed.sendPrompt(text)}
          stopRun={async () => window.threeRed.stop()}
        />
      }
      panel={
        // The 3D view card (DESIGN.md Card on the viewport tone); status and tabs cards come in 3.7.
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-card border border-hairline bg-viewport">
          <SceneView document={scene} label={t('scene.label')} />
        </div>
      }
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

createRoot(root).render(
  <StrictMode>
    <App store={store} i18n={i18n} />
  </StrictMode>
)
