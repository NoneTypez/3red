import { createRequire } from 'node:module'

/**
 * The SDK's own `claude` binary in the packaged app (7.3): electron-builder unpacks it next to
 * app.asar, because a process cannot be spawned from a file inside the archive. Undefined when
 * not packaged: the SDK finds the binary itself.
 */
export function claudeExecutable(
  isPackaged: boolean,
  resolve: (id: string) => string = createRequire(import.meta.url).resolve
): string | undefined {
  if (!isPackaged) return undefined
  // shortcut: arm64 only, as the build (ROADMAP 7.3); an Intel build needs the darwin-x64 package.
  return resolve('@anthropic-ai/claude-agent-sdk-darwin-arm64/claude').replace(
    /app\.asar([/\\])/,
    'app.asar.unpacked$1'
  )
}
