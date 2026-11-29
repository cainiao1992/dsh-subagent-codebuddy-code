/**
 * One-shot CodeBuddy Code subagent provider. Every run calls the official
 * Agent SDK's `query()` in the delegating session's workspace and exposes only
 * the final answer to the parent Session.
 *
 * The SDK spawns and owns the real CLI process; this provider never manages a
 * child process directly. Cancellation flows through an AbortController owned
 * per run, and only a strict `result:success` message completes a run.
 */

import { randomUUID } from 'node:crypto'
import { accessSync, constants, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import {
  probeEnvironment,
  readAcpModelCatalog,
  registerSettingsRoutes,
} from './settings.js'

export const name = 'subagent-codebuddy-code'
export const inject = ['subagents']

const DEFAULT_PROVIDER_NAME = 'codebuddy-code'
const DEFAULT_MODEL = ''
// `acceptEdits` lets the child read and change files without a prompt, which
// is what a delegated coding task usually needs. Commands stay refused.
const DEFAULT_PERMISSION_MODE = 'acceptEdits'
const DEFAULT_TOOLS = 'default'
const DEFAULT_EFFORT = ''
const DEFAULT_CONTEXT_WINDOW = ''
const DEFAULT_MODEL_ENV = ''
const DEFAULT_TIMEOUT_MS = 600_000
const MAX_DIAGNOSTIC_BYTES = 4_096
const DIAGNOSTIC_TRUNCATION_SUFFIX = '\n[diagnostic truncated]'
const PERMISSION_MODES = new Set([
  'default', 'acceptEdits', 'auto', 'dontAsk', 'plan', 'bypassPermissions',
])
const EFFORTS = new Set(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
const SDK_PACKAGE = '@tencent-ai/agent-sdk'

const NO_START_CAPABILITIES = Object.freeze({
  agentOptions: false,
  agentPreset: false,
  outputSchema: false,
  depthLimit: false,
})

const utf8Encoder = new TextEncoder()
const utf8Decoder = new TextDecoder()

/** Provider-authored failure safe to expose as a subagent diagnostic. */
class CodeBuddyFailure extends Error {
  constructor(stage, category, cause) {
    super(`Product subagent failure (product: CodeBuddy Code; stage: ${stage}; category: ${category})`,
      cause === undefined ? undefined : { cause })
    this.name = 'CodeBuddyFailure'
  }
}

/**
 * The SDK entry point is resolved lazily: a profile without the dependency
 * still activates the provider, and reports a clear diagnostic on first use.
 * @returns {Promise<Function>} the SDK `query` function.
 */
async function loadQuery() {
  try {
    const mod = await import(SDK_PACKAGE)
    if (typeof mod.query !== 'function') throw new Error('the SDK exports no query()')
    return mod.query
  } catch (error) {
    throw new CodeBuddyFailure('query-start', 'unknown',
      new Error(`cannot load ${SDK_PACKAGE}: ${error instanceof Error ? error.message : String(error)}`))
  }
}

/** Normalize a config row into a fully resolved provider config. */
function resolveConfig(raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const config = {
    providerName: value.providerName ?? DEFAULT_PROVIDER_NAME,
    model: value.model ?? DEFAULT_MODEL,
    permissionMode: value.permissionMode ?? DEFAULT_PERMISSION_MODE,
    tools: value.tools ?? DEFAULT_TOOLS,
    effort: value.effort ?? DEFAULT_EFFORT,
    contextWindow: value.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
    modelEnv: value.modelEnv ?? DEFAULT_MODEL_ENV,
    timeoutMs: value.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    env: value.env ?? {},
  }

  for (const [key, item] of Object.entries({
    providerName: config.providerName, permissionMode: config.permissionMode,
    model: config.model, tools: config.tools, effort: config.effort,
    contextWindow: config.contextWindow, modelEnv: config.modelEnv,
  })) {
    if (typeof item !== 'string') throw new Error(`subagent-codebuddy-code: ${key} must be a string`)
    if (['providerName', 'permissionMode'].includes(key) && item.length === 0) {
      throw new Error(`subagent-codebuddy-code: ${key} must not be empty`)
    }
  }
  if (!PERMISSION_MODES.has(config.permissionMode)) {
    throw new Error(`subagent-codebuddy-code: unsupported permissionMode: ${config.permissionMode}`)
  }
  if (config.effort !== '' && !EFFORTS.has(config.effort)) {
    throw new Error(`subagent-codebuddy-code: unsupported effort: ${config.effort}`)
  }
  if (config.contextWindow !== '' && !/^(auto|\d+[kKmM]?)$/.test(config.contextWindow)) {
    throw new Error('subagent-codebuddy-code: contextWindow must be "auto" or a token count like 400k')
  }
  if (!config.env || typeof config.env !== 'object' || Array.isArray(config.env)
    || Object.values(config.env).some(item => typeof item !== 'string')) {
    throw new Error('subagent-codebuddy-code: env must be a string dictionary')
  }
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs <= 0) {
    throw new Error('subagent-codebuddy-code: timeoutMs must be a positive integer')
  }
  return config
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
function boundDiagnostic(text) {
  const bytes = utf8Encoder.encode(text)
  if (bytes.byteLength <= MAX_DIAGNOSTIC_BYTES) return text
  const suffixBytes = utf8Encoder.encode(DIAGNOSTIC_TRUNCATION_SUFFIX).byteLength
  let limit = MAX_DIAGNOSTIC_BYTES - suffixBytes
  while (((bytes[limit] ?? 0) & 0b1100_0000) === 0b1000_0000) limit -= 1
  return utf8Decoder.decode(bytes.subarray(0, limit)) + DIAGNOSTIC_TRUNCATION_SUFFIX
}

/** Extract only the text portion of a one-shot task. */
function textTask(prompt) {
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

/** The tool whitelist is a CLI array, not the comma list the page stores. */
function toolList(value) {
  return value === 'default' ? undefined : value === '' ? [] : value.split(',').map(x => x.trim()).filter(Boolean)
}

/** Accept only a strict success result from the SDK's message stream. */
async function consume(queryStream) {
  let answer
  for await (const message of queryStream) {
    if (message.type !== 'result') continue
    if (message.subtype !== 'success' || message.is_error === true
      || typeof message.result !== 'string' || message.result.trim().length === 0) {
      throw new CodeBuddyFailure('query-run', 'product-error',
        new Error(typeof message.errors?.[0] === 'string' ? message.errors[0] : message.subtype))
    }
    answer = message.result
  }
  if (answer === undefined) throw new CodeBuddyFailure('query-run', 'invalid-result')
  return answer
}

/** Register the CodeBuddy Code one-shot provider. */
export function apply(ctx, raw) {
  const config = resolveConfig(raw)
  let current = config
  const currentConfig = () => current

  const persist = async (patch) => {
    const entry = ctx.fiber?.entry
    const editor = ctx.get?.('configEditor')
    if (entry === undefined || editor === undefined) {
      throw new Error('this profile cannot save plugin configuration')
    }
    let written
    await editor.edit(entry, (existing) => {
      written = { ...existing, ...patch }
      return written
    })
    current = resolveConfig(written ?? { ...raw, ...patch })
    return current
  }

  ctx.inject(['webServer'], webCtx => registerSettingsRoutes(webCtx, {
    current: currentConfig,
    persist,
    probe: signal => probeEnvironment(ctx, current, signal),
    models: async () => readAcpModelCatalog(),
    logger: (format, ...args) => {
      try {
        ctx.logger?.warn?.(format, ...args)
      } catch {
        // Route diagnostics cannot fail the request.
      }
    },
  }))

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
            runConfig.providerName, error?.message ?? String(error))
        } catch {
          // Host diagnostics are best effort only.
        }
      }

      let timer
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error('timed out'))
          reject(new CodeBuddyFailure('query-run', 'timeout', new Error(`exceeded ${runConfig.timeoutMs}ms`)))
        }, runConfig.timeoutMs)
      })
      void timeout.catch(() => {})

      const env = { ...process.env, ...runConfig.env }
      if (runConfig.modelEnv !== '') env.CODEBUDDY_MODEL = runConfig.modelEnv
      const options = {
        abortController: controller,
        cwd,
        permissionMode: runConfig.permissionMode,
        tools: toolList(runConfig.tools),
        persistSession: false,
        env,
      }
      if (runConfig.model !== '') options.model = runConfig.model
      if (runConfig.effort !== '') options.effort = runConfig.effort
      // `extraArgs` is deliberately reserved for settings flags; the compact
      // window has no Options field, so it goes through the settings payload.
      if (runConfig.contextWindow !== '') {
        options.extraArgs = { 'autocompact': runConfig.contextWindow }
      }

      let diagnostic
      const attempt = async () => {
        try {
          const query = await Promise.race([loadQuery(), timeout])
          clearTimeout(timer)
          if (controller.signal.aborted) throw new Error('cancelled')
          const answer = await consume(query({ prompt, options }))
          return { output: [{ type: 'text', text: answer }], stopReason: 'completed' }
        } catch (error) {
          clearTimeout(timer)
          if (controller.signal.aborted) throw error
          const failure = error instanceof CodeBuddyFailure
            ? error
            : new CodeBuddyFailure('query-run', 'unknown', error)
          diagnostic = boundDiagnostic(failure.message)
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
          return Promise.resolve()
        },
      }
    },
  })
}

/** Settle a run without ever rejecting the published result. */
function settleRunResult(parts) {
  return parts.attempt().then(
    result => parts.cancelled() ? { output: [], stopReason: 'aborted' } : result,
    () => {
      if (parts.cancelled()) return { output: [], stopReason: 'aborted' }
      const diagnostic = parts.collectDiagnostic?.()
      return { output: [], ...(diagnostic === undefined ? {} : { diagnostic }), stopReason: 'error' }
    },
  ).finally(() => parts.signal.removeEventListener('abort', parts.onAbort))
}
