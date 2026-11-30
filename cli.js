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
import { accessSync, constants, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Package that ships the CLI payload; index.js imports this for query(). */
export const SDK_PACKAGE = '@tencent-ai/agent-sdk'

/** Payload location, relative to the SDK package root. */
const PAYLOAD = join('cli', 'bin', 'codebuddy')

let cached

/**
 * Candidate SDK package roots, ordered by preference.
 *
 * Node resolution from this module is tried first. A Host loader may rewrite
 * module URLs, so the profile's node_modules is probed as well — the SDK is a
 * hard dependency, which is exactly where a package manager installs it.
 * @returns {string[]} Existing candidate roots, may be empty.
 */
function candidateRoots() {
  const roots = []

  // 1) The documented profile layout: the SDK is a hard dependency, so the
  // package manager installs it exactly here. This anchor survives a Host
  // loader that rewrites module URLs.
  if (process.env.DSH_PROFILE_DIR) {
    roots.push(join(process.env.DSH_PROFILE_DIR, 'node_modules', '@tencent-ai', 'agent-sdk'))
  }

  // 2) Node resolution from this module.
  try {
    const require = createRequire(import.meta.url)
    roots.push(dirname(require.resolve(SDK_PACKAGE)))
  } catch {
    // Node resolution failed; the walk below still applies.
  }

  // 3) Walk up from this module's own URL — covers a workspace layout where
  // the payload sits in a nested node_modules beside the bundle.
  let cursor = dirname(fileURLToPath(import.meta.url))
  for (let depth = 0; depth < 6 && cursor !== dirname(cursor); depth += 1) {
    roots.push(join(cursor, 'node_modules', '@tencent-ai', 'agent-sdk'))
    if (cursor.endsWith('node_modules')) {
      roots.push(join(cursor, '@tencent-ai', 'agent-sdk'))
    }
    cursor = dirname(cursor)
  }

  // Keep only roots that actually carry the payload, in preference order.
  return roots.filter((root, index) => existsSync(join(root, PAYLOAD)) && roots.indexOf(root) === index)
}

/**
 * Resolve and verify the bundled CLI once.
 * @returns {{path: string, sdkRoot: string}} Verified absolute paths.
 * @throws {Error} With the searched roots when the payload is missing.
 */
export function resolveBundledCli() {
  if (cached !== undefined) return cached

  const roots = candidateRoots()
  if (roots.length === 0) {
    throw new Error(
      `${SDK_PACKAGE} is not installed under any node_modules reachable from `
      + `${dirname(fileURLToPath(import.meta.url))}; reinstall the bundle`,
    )
  }

  for (const sdkRoot of roots) {
    const path = join(sdkRoot, PAYLOAD)
    try {
      accessSync(path, constants.X_OK)
      cached = { path, sdkRoot }
      return cached
    } catch {
      // A root without an executable payload is skipped; the next one may work.
    }
  }
  throw new Error(
    `the CLI payload was not found or not executable in: ${roots.join(', ')}; `
    + 'reinstall the bundle so its dependency payload is restored',
  )
}

/**
 * Absolute path of the SDK's JavaScript entry, resolved from the same package
 * root as the payload. Import the SDK through this path rather than by
 * package name: the Host loader may cache a failed bare-specifier resolution
 * from a previous install layout, and a file-path specifier is immune to
 * that.
 * @returns {string} Absolute entry path.
 * @throws {Error} When the payload is missing (same as resolveBundledCli).
 */
export function sdkEntryPath() {
  return join(resolveBundledCli().sdkRoot, 'lib', 'index.js')
}

/**
 * Import the SDK module through its absolute entry path, normalizing the
 * CJS/ESM interop shape.
 * @returns {Promise<object>} The SDK module (query/createSession/... at top level).
 */
export async function loadSdkModule() {
  const { pathToFileURL } = await import('node:url')
  const mod = await import(pathToFileURL(sdkEntryPath()).href)
  return mod.default?.query !== undefined || mod.default?.unstable_v2_createSession !== undefined
    ? { ...mod.default, ...mod }
    : mod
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
