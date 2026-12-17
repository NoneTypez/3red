// Preload script: runs sandboxed before the renderer and exposes only `window.threeRed`.
import { contextBridge, ipcRenderer } from 'electron'
import { createThreeRedApi } from './api'

contextBridge.exposeInMainWorld(
  'threeRed',
  createThreeRedApi(ipcRenderer, (payload) => {
    console.warn('3red: dropped an invalid agent event', payload)
  })
)
