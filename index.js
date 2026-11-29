/**
 * One-shot CodeBuddy Code subagent provider. Every run calls the official
 * Agent SDK's `query()` in the delegating session's workspace and exposes only
 * the final answer to the parent Session.
 *
 * Module map (start here):
 *   index.js    — this file: provider registration, one run's lifecycle
 *   shared.js   — config field definitions and the enums both halves consume
 *   cli.js      — resolves the CLI payload bundled with the SDK
 *   settings.js — HTTP routes for the settings page (validation lives in shared.js)
 *   client.js   — browser half; renders the page from /state and /models
 *
 * The SDK spawns and owns the real CLI process. This bundle resolves that
 * payload explicitly (see cli.js) so a missing dependency is reported at its
 * source instead of surfacing as an opaque transport failure.
 */

import { randomUUID } from 'node:crypto'
import { accessSync, constants, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { resolveBundledCli, SDK_PACKAGE } from './cli.js'
import { readAccount, registerSettingsRoutes } from './settings.js'
import { resolveConfig, withoutCredentialEnv } from './shared.js'

export const name = 'subagent-codebuddy-code'
export const inject = ['subagents']

const MAX_DIAGNOSTIC_BYTES = 4_096
const DIAGNOSTIC_TRUNCATION_SUFFIX = '\n[diagnostic truncated]'

const NO_START_CAPABILITIES = Object.freeze({
  agentOptions: false,
  agentPreset: false,
  outputSchema: false,
  depthLimit: false,
})

const utf8Encoder = new TextEncoder()
const utf8Decoder = new TextDecoder()

/** Provider-authored failure safe to expose as a subagent diagnostic. */
export class CodeBuddyFailure extends Error {
  constructor(stage, category, cause) {
    super(`Product subagent failure (product: CodeBuddy Code; stage: ${stage}; category: ${category})`,
      cause === undefined ? undefined : { cause })
    this.name = 'CodeBuddyFailure'
  }
}

/**
 * Flatten an error chain into one string.
 *
 * The wrapper message alone is a fixed template; the actionable detail lives
 * in `cause`. Without this, every failure looked identical in production and
 * required temporary logging to diagnose.
 */
export function describeError(error) {
  const parts = []
  let cursor = error
  const seen = new Set()
  while (cursor !== undefined && cursor !== null && !seen.has(cursor)) {
    seen.add(cursor)
    parts.push(cursor instanceof Error ? cursor.message : String(cursor))
    cursor = cursor.cause
  }
  return parts.join(' <- ')
}

/** Load the SDK's query function, preserving the original error as cause. */
async function loadQuery() {
  try {
    const mod = await import(SDK_PACKAGE)
    if (typeof mod.query !== 'function') throw new Error('the SDK exports no query()')
    return mod.query
  } catch (error) {
    const code = error instanceof Error ? (error.code ?? error.name) : 'unknown'
    throw new CodeBuddyFailure('query-start', 'unknown',
      new Error(`cannot load ${SDK_PACKAGE} (${code})`))
  }
}

/**
 * Tools whose file changes `acceptEdits` may auto-approve, matching the CLI's
 * own acceptEdits semantics. Command tools never qualify; an unattended run
 * has nobody to ask, so denials carry a reason the parent can act on.
 */
const EDIT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const COMMAND_TOOLS = new Set(['Bash', 'PowerShell', 'BashOutput', 'KillShell'])

/**
 * Resolve a permission request the way the selected permissionMode implies.
 * @param {string} permissionMode - The run's permission mode.
 * @param {string} toolName - The tool the child wants to use.
 * @returns {{allow: boolean, message?: string}} The decision.
 */
export function permissionDecision(permissionMode, toolName) {
  if (permissionMode === 'bypassPermissions') return { allow: true }
  if (permissionMode === 'acceptEdits') {
    if (EDIT_TOOLS.has(toolName) || !COMMAND_TOOLS.has(toolName)) return { allow: true }
    return {
      allow: false,
      message: `${toolName} needs a permission prompt and this run is unattended `
        + '(acceptEdits auto-approves file edits only). Switch the provider to '
        + 'bypassPermissions on the settings page to allow commands.',
    }
  }
  return {
    allow: false,
    message: `${toolName} needs a permission prompt under ${permissionMode} and `
      + 'this run is unattended. acceptEdits or bypassPermissions allow more.',
  }
}

/** Validate a child working directory before crossing the process boundary. */
function assertUsableCwd(cwd) {
  if (!isAbsolute(cwd)) {
    throw new Error(`subagent-codebuddy-code: child cwd must be an absolute path: ${cwd}`)
  }
  try {
    if (!statSync(cwd).isDirectory()) throw new Error('not a directory')
    accessSync(cwd, constants.X_OK)
  } catch {
    throw new Error(`subagent-codebuddy-code: child cwd is not an accessible directory: ${cwd}`)
  }
  return cwd
}

/** Bound a diagnostic without splitting a UTF-8 sequence. */
export function boundDiagnostic(text) {
  const bytes = utf8Encoder.encode(text)
  if (bytes.byteLength <= MAX_DIAGNOSTIC_BYTES) return text
  const suffixBytes = utf8Encoder.encode(DIAGNOSTIC_TRUNCATION_SUFFIX).byteLength
  let limit = MAX_DIAGNOSTIC_BYTES - suffixBytes
  while (((bytes[limit] ?? 0) & 0b1100_0000) === 0b1000_0000) limit -= 1
  return utf8Decoder.decode(bytes.subarray(0, limit)) + DIAGNOSTIC_TRUNCATION_SUFFIX
}

/** Extract only the text portion of a one-shot task. */
export function textTask(prompt) {
  if (!Array.isArray(prompt) || prompt.length === 0) {
    throw new Error('subagent-codebuddy-code: the one-shot task must contain text blocks')
  }
  const texts = []
  for (const block of prompt) {
    if (!block || block.type !== 'text' || typeof block.text !== 'string') {
      throw new Error('subagent-codebuddy-code: the one-shot task must contain only text blocks')
    }
    texts.push(block.text)
  }
  if (texts.every(text => text.trim().length === 0)) {
    throw new Error('subagent-codebuddy-code: the one-shot task must not be empty')
  }
  return texts.join('')
}

/** The whitelist is a CLI array, not the comma list the page stores. */
export function toolList(value) {
  if (value === 'default') return undefined
  if (value === '') return []
  return value.split(',').map(item => item.trim()).filter(Boolean)
}

/**
 * Accept only a strict success result from the SDK's message stream, and close
 * the stream on every exit path so the SDK can settle its child process.
 */
export async function consume(queryStream) {
  let answer
  try {
    for await (const message of queryStream) {
      if (message.type !== 'result') continue
      if (message.subtype !== 'success' || message.is_error === true
        || typeof message.result !== 'string' || message.result.trim().length === 0) {
        throw new CodeBuddyFailure('query-run', 'product-error',
          new Error(typeof message.errors?.[0] === 'string' ? message.errors[0] : message.subtype))
      }
      answer = message.result
    }
  } finally {
    // A cancelled for-await loop does not run the SDK generator's own
    // cleanup. return() calls interrupt() + cleanup(), which closes the
    // transport and reaps the CLI process.
    if (typeof queryStream?.return === 'function') {
      try { await queryStream.return() } catch { /* already closing */ }
    }
  }
  if (answer === undefined) throw new CodeBuddyFailure('query-run', 'invalid-result')
  return answer
}

/** Register the CodeBuddy Code one-shot provider. */
export function apply(ctx, raw) {
  const config = resolveConfig(raw)
  let current = config
  const currentConfig = () => current

  // configEditor is probed instead of injected on purpose: delegations must
  // keep working in profiles without it; only settings-page saving degrades,
  // and the throw below is that degradation.
  const persist = async (patch) => {
    const entry = ctx.fiber?.entry
    const editor = ctx.get?.('configEditor')
    if (entry === undefined || editor === undefined) {
      throw new Error('this profile cannot save plugin configuration')
    }
    const candidate = resolveConfig({ ...current, ...patch })
    await editor.edit(entry, (existing) => ({ ...existing, ...patch }))
    current = candidate
    return current
  }

  ctx.inject(['webServer'], webCtx => registerSettingsRoutes(webCtx, {
    current: currentConfig,
    persist,
    account: (env) => readAccount(env, new AbortController().signal),
    logger: (format, ...args) => {
      try {
        ctx.logger?.warn?.(format, ...args)
      } catch {
        // Route diagnostics cannot fail the request.
      }
    },
  }))

  // Verify the payload once at activation so a broken install is visible in
  // the host log before the first delegation fails.
  try {
    const { path } = resolveBundledCli()
    ctx.logger?.debug?.('subagent-codebuddy-code: cli payload at %s', path)
  } catch (error) {
    ctx.logger?.warn?.('subagent-codebuddy-code: %s', describeError(error))
  }

  ctx.subagents.registerProvider({
    name: config.providerName,
    capabilities: NO_START_CAPABILITIES,
    inheritsParentContext: false,

    async start(request) {
      const runConfig = currentConfig()
      const prompt = textTask(request.prompt)
      if (request.signal.aborted) {
        throw new Error('subagent-codebuddy-code: request was aborted before startup')
      }
      const cwd = assertUsableCwd(request.cwd)

      const controller = new AbortController()
      const onAbort = () => {
        if (!controller.signal.aborted) controller.abort(new Error('cancelled by parent'))
      }
      request.signal.addEventListener('abort', onAbort, { once: true })

      const logFailure = (error) => {
        try {
          ctx.logger?.warn?.('subagent-codebuddy-code "%s": child run failed: %s',
            runConfig.providerName, describeError(error))
        } catch {
          // Host diagnostics are best effort only.
        }
      }

      let timer
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const failure = new CodeBuddyFailure('query-run', 'timeout',
            new Error(`exceeded ${runConfig.timeoutMs}ms`))
          // settleRunResult masks every controller abort as 'aborted', so
          // without logging here a timed-out run would leave no trace at all.
          logFailure(failure)
          controller.abort(new Error('timed out'))
          reject(failure)
        }, runConfig.timeoutMs)
      })
      // attempt() attaches the race only after loadQuery() resolves; this
      // swallows the rejection in that window so it cannot go unhandled.
      void timeout.catch(() => {})

      // The SDK denies every permission request when no handler is provided —
      // even the file edits acceptEdits is supposed to auto-approve. Own the
      // decision here so the mode's semantics are explicit and testable.
      const canUseTool = async (toolName) => {
        const decision = permissionDecision(runConfig.permissionMode, toolName)
        return decision.allow
          ? { behavior: 'allow' }
          : { behavior: 'deny', message: decision.message }
      }
      const options = {
        abortController: controller,
        cwd,
        permissionMode: runConfig.permissionMode,
        canUseTool,
        tools: toolList(runConfig.tools),
        persistSession: false,
        // Browser mode delegates authentication to the CLI's keyring token:
        // the credential variables are blanked so neither the stored config
        // nor the Host's own process environment can override it.
        env: runConfig.authMethod === 'browser' ? withoutCredentialEnv(runConfig.env) : runConfig.env,
        pathToCodeBuddyCode: resolveBundledCli().path,
      }
      if (runConfig.model !== '') options.model = runConfig.model
      if (runConfig.effort !== '') options.effort = runConfig.effort
      if (runConfig.contextWindow !== '') {
        // The field pattern admits '400K'; normalise to the lowercase form
        // the option list and the CLI's own output use.
        options.extraArgs = { autocompact: runConfig.contextWindow.toLowerCase() }
      }
      if (runConfig.modelEnv !== '') options.env = { ...options.env, CODEBUDDY_MODEL: runConfig.modelEnv }

      let diagnostic
      let stream
      const attempt = async () => {
        try {
          const query = await loadQuery()
          if (controller.signal.aborted) throw new Error('cancelled')
          stream = query({ prompt, options })
          // The timeout must cover the whole stream, not only module loading.
          const answer = await Promise.race([consume(stream), timeout])
          clearTimeout(timer)
          return { output: [{ type: 'text', text: answer }], stopReason: 'completed' }
        } catch (error) {
          clearTimeout(timer)
          if (controller.signal.aborted) throw error
          const failure = error instanceof CodeBuddyFailure
            ? error
            : new CodeBuddyFailure('query-run', 'unknown', error)
          diagnostic = boundDiagnostic(describeError(failure))
          logFailure(failure)
          throw failure
        }
      }

      const result = settleRunResult({
        attempt,
        cancelled: () => controller.signal.aborted,
        collectDiagnostic: () => diagnostic,
        signal: request.signal,
        onAbort,
      })

      return {
        id: randomUUID(),
        result,
        dispose() {
          request.signal.removeEventListener('abort', onAbort)
          if (!controller.signal.aborted) controller.abort(new Error('disposed by host'))
          // Wait for the generator's return() so the SDK has reaped the CLI
          // process before the host reports the run as disposed.
          if (stream !== undefined && typeof stream.return === 'function') {
            return stream.return().catch(() => {})
          }
          return Promise.resolve()
        },
      }
    },
  })
}

/** Settle a run without ever rejecting the published result. */
export function settleRunResult(parts) {
  return parts.attempt().then(
    result => parts.cancelled() ? { output: [], stopReason: 'aborted' } : result,
    () => {
      if (parts.cancelled()) return { output: [], stopReason: 'aborted' }
      const diagnostic = parts.collectDiagnostic?.()
      return { output: [], ...(diagnostic === undefined ? {} : { diagnostic }), stopReason: 'error' }
    },
  ).finally(() => parts.signal.removeEventListener('abort', parts.onAbort))
}
