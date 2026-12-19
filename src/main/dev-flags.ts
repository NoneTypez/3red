/** Development flags read from `.env` (see `.env.example`). Pure, so tests run without Electron. */
export function shouldOpenDevTools(options: {
  isPackaged: boolean
  flag: string | undefined
}): boolean {
  return !options.isPackaged && options.flag === 'true'
}

/**
 * Whether to show the window once it is ready. End-to-end tests set `THREERED_HIDE_WINDOW=1` at
 * run time so their windows never appear or take focus; the packaged app always shows it.
 */
export function shouldShowWindow(options: {
  isPackaged: boolean
  hideFlag: string | undefined
}): boolean {
  return options.isPackaged || options.hideFlag !== '1'
}
