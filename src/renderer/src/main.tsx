import type { TFunction } from 'i18next'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { useStore } from 'zustand'
import { type AgentStore, createAgentStore } from './agent/store'
import { ChatPanel } from './chat/ChatPanel'
import { createI18n, pickLanguage } from './i18n'
import { SceneView } from './scene/SceneView'
import './styles/app.css'

function App({ store, t }: { store: AgentStore; t: TFunction }) {
  const scene = useStore(store, (state) => state.scene)
  return (
    <div className="fixed inset-0 flex">
      <div className="relative min-w-0 flex-1">
        <SceneView document={scene} />
      </div>
      <ChatPanel
        store={store}
        t={t}
        sendPrompt={(text) => window.threeRed.sendPrompt(text)}
        stopRun={async () => window.threeRed.stop()}
      />
    </div>
  )
}

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root is missing')

const store = createAgentStore()
// Subscribed for the life of the page, so no event is missed before React mounts.
window.threeRed.onAgentEvent((event) => store.getState().apply(event))

const i18n = await createI18n(pickLanguage(navigator.language))
document.documentElement.lang = i18n.language

createRoot(root).render(
  <StrictMode>
    <App store={store} t={i18n.t} />
  </StrictMode>
)
