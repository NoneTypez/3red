/** Development flags read from `.env` (see `.env.example`). Pure, so tests run without Electron. */
export function shouldOpenDevTools(options: {
  isPackaged: boolean
  flag: string | undefined
}): boolean {
  return !options.isPackaged && options.flag === 'true'
}
