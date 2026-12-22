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

/**
 * A directory to use as the app's userData instead of `Application Support/3red`. End-to-end
 * tests set `THREERED_USER_DATA` so stored settings never leak into the owner's real data; the
 * packaged app ignores it.
 */
export function userDataOverride(options: {
  isPackaged: boolean
  dir: string | undefined
}): string | undefined {
  return !options.isPackaged && options.dir ? options.dir : undefined
}

/**
 * A file to save exports to without the save dialog (7.1). End-to-end tests set
 * `THREERED_EXPORT_PATH` because they cannot click a native dialog; the packaged app ignores it.
 */
export function exportPathOverride(options: {
  isPackaged: boolean
  path: string | undefined
}): string | undefined {
  return !options.isPackaged && options.path ? options.path : undefined
}
