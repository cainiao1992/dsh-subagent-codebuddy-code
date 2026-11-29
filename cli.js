/**
 * A single source of truth for the CodeBuddy CLI payload bundled with the
 * Agent SDK.
 *
 * Nothing else in this bundle should search directories for the CLI. The SDK
 * resolves its own payload when `pathToCodeBuddyCode` is omitted, and that
 * silent fallback is what turns a missing payload into an opaque "stdout
 * closed unexpectedly" error. Resolving explicitly here gives one checkable
 * answer that both the run path and the settings page can report.
 *
 * @module @cainiao1992/dsh-subagent-codebuddy-code/cli
 */

import { createRequire } from 'node:module'
import { accessSync, constants } from 'node:fs'
import { dirname, join } from 'node:path'

/** Package that ships the CLI payload. */
const SDK_PACKAGE = '@tencent-ai/agent-sdk'

/** Payload location, relative to the SDK package root. */
const PAYLOAD = join('cli', 'bin', 'codebuddy')

let cached

/**
 * Resolve and verify the bundled CLI once.
 *
 * `exports` does not expose `package.json`, so resolve the SDK entry and walk
 * up to its package root. Both pnpm and npm layouts reduce to the same shape.
 * @returns {{path: string, sdkRoot: string}} Verified absolute paths.
 * @throws {Error} With the attempted path when the payload is missing.
 */
export function resolveBundledCli() {
  if (cached !== undefined) return cached
  const require = createRequire(import.meta.url)
  const { existsSync } = require('node:fs')
  let from
  try {
    // Some DSH hosts reject a package.json subpath export; the entry module is
    // always exported, so walking up from it is the stable route.
    from = dirname(require.resolve(SDK_PACKAGE))
  } catch (error) {
    throw new Error(`cannot locate ${SDK_PACKAGE}: ${error instanceof Error ? error.message : String(error)}`)
  }
  // Walk up to the package root that actually carries the payload. Node's
  // resolution already starts inside node_modules, so the first hit is the
  // copy that `query()` itself would load.
  let sdkRoot = dirname(from)
  while (sdkRoot !== dirname(sdkRoot) && !existsSync(join(sdkRoot, PAYLOAD))) {
    sdkRoot = dirname(sdkRoot)
  }
  if (!existsSync(join(sdkRoot, PAYLOAD))) {
    throw new Error(`no ${PAYLOAD} found under ${from} or any of its parents`)
  }
  const path = join(sdkRoot, PAYLOAD)
  try {
    accessSync(path, constants.X_OK)
  } catch {
    throw new Error(
      `the CLI bundled with ${SDK_PACKAGE} is missing or not executable at ${path}; `
      + 'reinstall the bundle so its dependency payload is restored',
    )
  }
  cached = { path, sdkRoot }
  return cached
}

/**
 * Describe the payload for the settings page without throwing.
 * @returns {{ok: boolean, path?: string, error?: string}} Check result.
 */
export function describeBundledCli() {
  try {
    const { path } = resolveBundledCli()
    return { ok: true, path }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
