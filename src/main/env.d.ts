// Variables electron-vite loads from `.env` into the main process bundle (prefix MAIN_VITE_).
interface ImportMetaEnv {
  readonly MAIN_VITE_OPEN_DEVTOOLS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
