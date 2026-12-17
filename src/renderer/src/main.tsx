import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { emptyScene } from '../../shared/scene'
import { SceneView } from './scene/SceneView'

function App() {
  // The document comes from the agent from task 1.7 on.
  return <SceneView document={emptyScene} />
}

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root is missing')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
