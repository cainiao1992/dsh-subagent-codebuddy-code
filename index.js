/**
 * One-shot CodeBuddy Code subagent provider. Each run starts a fresh,
 * unattended `codebuddy -p` process in the delegating session's workspace and
 * exposes only its final answer to the parent Session.
 *
 * The CLI is driven through the shared subprocess seam; its credential-scrubbed
 * environment and managed process range keep child activity out of the parent.
 */

import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { existsSync } from 'node:fs'
import { accessSync, constants, statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { probeEnvironment, readAcpModelCatalog, registerSettingsRoutes } from './settings.js'

export const name = 'subagent-codebuddy-code'
export const inject = ['subagents', 'subprocess']

const DEFAULT_PROVIDER_NAME = 'codebuddy-code'
const DEFAULT_BIN = 'codebuddy'
// Node interpreter used to run the SDK's bundled CLI script. Derived from the
// running harness rather than assumed to be on PATH.
const NODE_BIN = 'node'
// The Agent SDK ships a complete CLI so a user who has never installed
// CodeBuddy can delegate without a separate setup step.
const SDK_PACKAGE = '@tencent-ai/agent-sdk'
const DEFAULT_MODEL = ''
// `acceptEdits` lets the child read and change files without a prompt, which
// is what a delegated coding task usually needs. It still refuses commands and
// anything else that would require approval, so shell access stays opt-in.
const DEFAULT_PERMISSION_MODE = 'acceptEdits'
// `default` is the CLI's own "enable every built-in tool" value. A parent
// that delegates a task generally expects the child to be able to act, so the
// provider starts permissive and lets the settings page narrow it.
const DEFAULT_TOOLS = 'default'
const DEFAULT_EFFORT = ''
const DEFAULT_CONTEXT_WINDOW = ''
const EFFORTS = new Set(['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
const DEFAULT_TIMEOUT_MS = 600_000
const DEFAULT_DISPOSE_GRACE_MS = 3_000
const DEFAULT_MAX_STDOUT_BYTES = 8 * 1024 * 1024
const DEFAULT_MAX_STDERR_BYTES = 16 * 1024
const MAX_DIAGNOSTIC_BYTES = 4_096
const DIAGNOSTIC_TRUNCATION_SUFFIX = '\n[diagnostic truncated]'
const PERMISSION_MODES = new Set([
  'default',
  'acceptEdits',
  'auto',
  'dontAsk',
  'plan',
  'bypassPermissions',
])

const NO_START_CAPABILITIES = Object.freeze({
  agentOptions: false,
  agentPreset: false,
  outputSchema: false,
  depthLimit: false,
})

const utf8Encoder = new TextEncoder()
const utf8Decoder = new TextDecoder()

/** Provider-authored failure that is safe to expose as a subagent diagnostic. */
class CodeBuddyFailure extends Error {
  constructor(stage, category, facts = {}, cause) {
    const fields = [
      'product: CodeBuddy Code',
      `stage: ${stage}`,
      `category: ${category}`,
    ]
    if (facts.exitCode !== undefined && facts.exitCode !== null) {
      fields.push(`exit code: ${facts.exitCode}`)
    }
    if (facts.signal !== undefined && facts.signal !== null) {
      fields.push(`signal: ${facts.signal}`)
    }
    super(`Product subagent failure (${fields.join('; ')})`, cause === undefined ? undefined : { cause })
    this.name = 'CodeBuddyFailure'
  }
}

/**
 * Normalize a config row into a fully resolved provider config.
 * @param {unknown} raw - Row config from the profile patch.
 * @returns {object} Normalized config.
 */
function resolveConfig(raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const config = {
    providerName: value.providerName ?? DEFAULT_PROVIDER_NAME,
    bin: value.bin ?? DEFAULT_BIN,
    model: value.model ?? DEFAULT_MODEL,
    permissionMode: value.permissionMode ?? DEFAULT_PERMISSION_MODE,
    tools: value.tools ?? DEFAULT_TOOLS,
    effort: value.effort ?? DEFAULT_EFFORT,
    contextWindow: value.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
    extraArgs: value.extraArgs ?? [],
    env: value.env ?? {},
    timeoutMs: value.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    disposeGraceMs: value.disposeGraceMs ?? DEFAULT_DISPOSE_GRACE_MS,
    maxStdoutBytes: value.maxStdoutBytes ?? DEFAULT_MAX_STDOUT_BYTES,
    maxStderrBytes: value.maxStderrBytes ?? DEFAULT_MAX_STDERR_BYTES,
  }
  for (const [key, item] of Object.entries({
    providerName: config.providerName, bin: config.bin, permissionMode: config.permissionMode,
  })) {
    if (typeof item !== 'string' || item.length === 0) {
      throw new Error(`subagent-codebuddy-code: ${key} must be a non-empty string`)
    }
  }
  if (config.effort !== '' && !EFFORTS.has(config.effort)) {
    throw new Error(`subagent-codebuddy-code: unsupported effort: ${config.effort}`)
  }
  if (config.contextWindow !== '' && !/^(auto|\d+[kKmM]?)$/.test(config.contextWindow)) {
    throw new Error('subagent-codebuddy-code: contextWindow must be "auto" or a token count like 400k')
  }
  for (const [key, item] of Object.entries({ model: config.model, tools: config.tools })) {
    if (typeof item !== 'string') {
      throw new Error(`subagent-codebuddy-code: ${key} must be a string`)
    }
  }
  if (!PERMISSION_MODES.has(config.permissionMode)) {
    throw new Error(`subagent-codebuddy-code: unsupported permissionMode: ${config.permissionMode}`)
  }
  if (!Array.isArray(config.extraArgs) || config.extraArgs.some(arg => typeof arg !== 'string')) {
    throw new Error('subagent-codebuddy-code: extraArgs must be an array of strings')
  }
  if (!config.env || typeof config.env !== 'object' || Array.isArray(config.env)
    || Object.values(config.env).some(item => typeof item !== 'string')) {
    throw new Error('subagent-codebuddy-code: env must be a string dictionary')
  }
  for (const [key, item] of Object.entries({
    timeoutMs: config.timeoutMs, disposeGraceMs: config.disposeGraceMs,
    maxStdoutBytes: config.maxStdoutBytes, maxStderrBytes: config.maxStderrBytes,
  })) {
    if (!Number.isFinite(item) || item <= 0 || !Number.isSafeInteger(item)) {
      throw new Error(`subagent-codebuddy-code: ${key} must be a positive safe integer`)
    }
  }
  return config
}

/**
 * Validate a child working directory before crossing the process boundary.
 * @param {string} cwd - Candidate directory.
 * @returns {string} The validated directory.
 */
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

/**
 * Keep provider-authored diagnostics bounded without splitting a UTF-8 sequence.
 * @param {string} text - Diagnostic text.
 * @returns {string} Bounded diagnostic.
 */
function boundDiagnostic(text) {
  const bytes = utf8Encoder.encode(text)
  if (bytes.byteLength <= MAX_DIAGNOSTIC_BYTES) return text
  const suffixBytes = utf8Encoder.encode(DIAGNOSTIC_TRUNCATION_SUFFIX).byteLength
  let limit = MAX_DIAGNOSTIC_BYTES - suffixBytes
  while (((bytes[limit] ?? 0) & 0b1100_0000) === 0b1000_0000) limit -= 1
  return utf8Decoder.decode(bytes.subarray(0, limit)) + DIAGNOSTIC_TRUNCATION_SUFFIX
}

/**
 * Extract only the text portion of a one-shot task.
 * @param {readonly object[]} prompt - Shared task blocks.
 * @returns {string} Exact concatenated task text.
 */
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

/** Map a CLI error subtype to a stable failure category. */
function errorCategory(subtype) {
  if (subtype.includes('turns') || subtype.includes('budget')) return 'limit'
  if (subtype.includes('execution')) return 'product-error'
  return 'unknown'
}

/**
 * Classify and accept a CodeBuddy CLI JSON result frame.
 * @param {unknown} value - Parsed JSON value.
 * @returns {string} Final answer text.
 */
function acceptResult(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CodeBuddyFailure('query-run', 'invalid-result')
  }
  const subtype = typeof value.subtype === 'string' ? value.subtype : ''
  if (value.is_error === true || subtype.startsWith('error')) {
    throw new CodeBuddyFailure('query-run', errorCategory(subtype), {}, new Error(subtype))
  }
  if (subtype !== '' && subtype !== 'success') {
    throw new CodeBuddyFailure('query-run', 'invalid-result', {}, new Error(subtype))
  }
  if (typeof value.result !== 'string' || value.result.trim().length === 0) {
    throw new CodeBuddyFailure('query-run', 'invalid-result')
  }
  return value.result
}

/**
 * Find the result frame in a JSON array, a single object, or NDJSON frames.
 * CodeBuddy 2.187.0 emits a pretty-printed array for `--output-format json`
 * and newline-delimited frames for `stream-json`.
 * @param {string} stdout - Complete stdout text.
 * @returns {string} Final answer text.
 */
function parseStdout(stdout) {
  const trimmed = stdout.trim()
  if (trimmed.length === 0) {
    throw new CodeBuddyFailure('query-run', 'invalid-result')
  }
  let frames
  try {
    const parsed = JSON.parse(trimmed)
    frames = Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    frames = []
    for (const line of trimmed.split('\n')) {
      try {
        frames.push(JSON.parse(line.trim()))
      } catch {
        // Non-JSON lines are ignored; a missing result frame fails below.
      }
    }
  }
  const result = frames.findLast(item => item && item.type === 'result')
  if (result === undefined) {
    throw new CodeBuddyFailure('query-run', 'invalid-result')
  }
  return acceptResult(result)
}

/**
 * Locate the CLI bundled inside `@tencent-ai/agent-sdk`.
 *
 * The package does not export `package.json`, so resolve its entry module and
 * walk up to the package root, where `cli/bin/codebuddy` sits. Returns
 * undefined when the SDK is absent or its payload is missing — a caller then
 * reports the ordinary "no CLI" failure instead of a stack trace.
 * @returns {string | undefined} Absolute path to the bundled CLI.
 */
function bundledCliPath() {
  try {
    const require = createRequire(import.meta.url)
    let dir = dirname(require.resolve(SDK_PACKAGE))
    for (let depth = 0; depth < 6; depth += 1) {
      const candidate = join(dir, 'cli', 'bin', 'codebuddy')
      if (existsSync(candidate)) return candidate
      dir = dirname(dir)
    }
  } catch {
    // The SDK is not installed; the other routes still apply.
  }
  return undefined
}

/**
 * Resolve how the CodeBuddy CLI is launched: a `codebuddy` the user already has,
 * otherwise the CLI bundled with the Agent SDK. Neither being available is a
 * configuration failure, not a fallback to some other product.
 * @param ctx - Cordis context carrying the subprocess seam.
 * @param config - Resolved provider config.
 * @param signal - Cancellation for the executable lookups.
 * @returns Launch plan: resolved argv prefix and which route matched.
 */
async function resolveLaunch(ctx, config, signal) {
  const failures = []

  // 1) A CodeBuddy the user already installed.
  try {
    const executable = await ctx.subprocess.resolveExecutable(config.bin, config.env, signal)
    return { executable, base: [executable], via: 'path' }
  } catch (error) {
    failures.push({ candidate: config.bin, error })
  }

  // 2) The CLI shipped inside the Agent SDK, which is a hard dependency of this
  // bundle: the payload is already on disk, so a first delegation needs no
  // download. It is a Node script rather than a native binary, so it runs as
  // `node <script>`.
  const bundled = bundledCliPath()
  if (bundled === undefined) {
    failures.push({ candidate: SDK_PACKAGE, error: new Error('the package is not installed') })
  } else {
    try {
      const node = await resolveNodeInterpreter(ctx, config, signal)
      return { executable: bundled, base: [node, bundled], via: 'bundled' }
    } catch (error) {
      failures.push({ candidate: `${SDK_PACKAGE} (node)`, error })
    }
  }

  throw new CodeBuddyFailure('query-start', 'unknown', {}, new AggregateError(
    failures.map(({ candidate, error }) => new Error(
      `"${candidate}" could not be started: ${error instanceof Error ? error.message : String(error)}`,
    )),
    `CodeBuddy Code CLI is unavailable: "${config.bin}" is not usable and the bundled ${SDK_PACKAGE} `
      + 'payload could not be started',
  ))
}

/**
 * Find the Node binary that runs the bundled CLI script.
 *
 * The harness itself runs on Node, so its own executable is the reliable
 * answer; a build that cannot report one falls back to the PATH lookup.
 * @param {object} ctx - Cordis context with the subprocess seam.
 * @param {object} config - Resolved provider config.
 * @param {AbortSignal} signal - Cancellation for the lookup.
 * @returns {Promise<string>} Absolute Node executable path.
 */
async function resolveNodeInterpreter(ctx, config, signal) {
  // ELECTRON_RUN_AS_NODE makes the Desktop executable behave as Node, but the
  // bundled CLI is a plain script, so prefer a real `node` when one exists.
  try {
    return await ctx.subprocess.resolveExecutable(NODE_BIN, config.env, signal)
  } catch {
    if (typeof process.execPath === 'string' && process.execPath !== '') return process.execPath
    throw new Error('no Node.js interpreter was found to run the bundled CLI')
  }
}

/**
 * Build the exact CLI argv for one unattended run.
 * @param {readonly string[]} base - Executable prefix from {@link resolveLaunch}.
 * @param {object} config - Resolved provider config.
 * @returns {readonly string[]} Fully specified argv.
 */
function buildArgv(base, config) {
  return [
    ...base,
    '--print',
    '--output-format', 'json',
    '--input-format', 'text',
    '--permission-mode', config.permissionMode,
    '--tools', config.tools,
    '--no-session-persistence',
    ...config.model === '' ? [] : ['--model', config.model],
    ...config.effort === '' ? [] : ['--effort', config.effort],
    ...config.contextWindow === '' ? [] : ['--autocompact', config.contextWindow],
    ...config.extraArgs,
  ]
}

/**
 * Read the complete collected stdout. A lossy read means the JSON envelope was
 * truncated, so the result can never be valid.
 * @param {object} collected - Subprocess collected outputs.
 * @returns {string} Captured stdout.
 */
function readStdout(collected) {
  const reader = collected.stdout
  if (reader === undefined) return ''
  const { text, lossy } = reader.readFrom(0)
  if (lossy) {
    throw new CodeBuddyFailure('query-run', 'invalid-result', {}, new Error('stdout buffer overflowed'))
  }
  return text
}

/**
 * Register the CodeBuddy Code one-shot provider.
 * @param {object} ctx - Cordis context carrying subagents and subprocess.
 * @param {unknown} raw - Provider configuration.
 */
export function apply(ctx, raw) {
  const config = resolveConfig(raw)
  // The settings page writes through the config editor, which restarts this
  // plugin for ordinary fields; a live write is still read from here so the
  // probe and the next launch see it without waiting for a reload.
  let current = config
  const currentConfig = () => current

  const persist = async (patch) => {
    const entry = ctx.fiber?.entry
    const editor = ctx.get?.('configEditor')
    if (entry === undefined || editor === undefined) {
      throw new Error('this profile cannot save plugin configuration')
    }
    // The editor resolves with void: keep the candidate locally so the page
    // reflects what was written before the Loader restarts this plugin.
    let written
    await editor.edit(entry, (existing) => {
      written = { ...existing, ...patch }
      return written
    })
    current = resolveConfig(written ?? { ...raw, ...patch })
    return current
  }

  // Settings routes are optional: a profile without a web server still
  // registers the provider and simply has no configuration page.
  ctx.inject(['webServer'], webCtx => registerSettingsRoutes(webCtx, {
    current: currentConfig,
    persist,
    probe: signal => probeEnvironment(ctx, current, signal, bundledCliPath()),
    models: async (configForCatalog) => {
      // Reuse the same resolution a delegation would use, so the page reports
      // the catalogue of the CLI that will actually run the task.
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(new Error('timed out')), 30_000)
      try {
        const launch = await resolveLaunch(ctx, configForCatalog, controller.signal)
        const catalog = await readAcpModelCatalog({
          base: launch.base, cwd: process.cwd(), env: configForCatalog.env,
        }, controller.signal)
        return { ...catalog, via: launch.via }
      } finally {
        clearTimeout(timer)
      }
    },
    logger: (format, ...args) => {
      try {
        ctx.logger?.warn?.(format, ...args)
      } catch {
        // Route diagnostics cannot fail the request.
      }
    },
  }))

  ctx.subagents.registerProvider({
    // The registry name is fixed at activation; a settings save restarts the
    // plugin for ordinary fields, which re-registers under the new one.
    name: config.providerName,
    capabilities: NO_START_CAPABILITIES,
    inheritsParentContext: false,

    /** @param {object} request - Resolved shared subagent start request. */
    async start(request) {
      // One snapshot per run: a settings save mid-run must not change the
      // budget or environment of a child already being launched.
      const runConfig = currentConfig()
      const prompt = textTask(request.prompt)
      if (request.signal.aborted) {
        throw new Error('subagent-codebuddy-code: request was aborted before CLI startup')
      }

      const cwd = assertUsableCwd(request.cwd)
      let launch
      let argv
      try {
        launch = await resolveLaunch(ctx, runConfig, request.signal)
        argv = buildArgv(launch.base, runConfig)
      } catch (error) {
        if (request.signal.aborted) {
          throw new Error('subagent-codebuddy-code: request was aborted before CLI startup')
        }
        throw error instanceof CodeBuddyFailure
          ? error
          : new CodeBuddyFailure('query-start', 'unknown', {}, error)
      }
      if (request.signal.aborted) {
        throw new Error('subagent-codebuddy-code: request was aborted before CLI startup')
      }

      const controller = new AbortController()
      const requestCancel = () => {
        if (!controller.signal.aborted) {
          controller.abort(new Error('subagent-codebuddy-code: run cancelled locally'))
        }
      }
      const onAbort = () => { requestCancel() }
      request.signal.addEventListener('abort', onAbort, { once: true })

      const logFailure = (error) => {
        try {
          ctx.logger?.warn?.(
            'subagent-codebuddy-code "%s": child run failed: %s',
            runConfig.providerName, error?.message ?? String(error),
          )
        } catch {
          // Host diagnostics are best effort only.
        }
      }

      let timeoutTimer
      const timeout = new Promise((_, reject) => {
        timeoutTimer = setTimeout(() => {
          controller.abort(new Error('subagent-codebuddy-code: run timed out'))
          reject(new CodeBuddyFailure('query-run', 'timeout', {}, new Error(`exceeded ${runConfig.timeoutMs}ms`)))
        }, runConfig.timeoutMs)
      })
      void timeout.catch(() => {})

      let child
      try {
        child = ctx.subprocess.spawn({
          argv,
          cwd,
          stdio: {
            stdin: { data: prompt },
            stdout: { maxBytes: runConfig.maxStdoutBytes },
            stderr: { maxBytes: runConfig.maxStderrBytes },
          },
          graceMs: runConfig.disposeGraceMs,
          env: runConfig.env,
          signal: controller.signal,
        })
      } catch (error) {
        clearTimeout(timeoutTimer)
        request.signal.removeEventListener('abort', onAbort)
        throw new CodeBuddyFailure('query-start', 'unknown', {}, error)
      }

      const exitFailure = (outcome) => new CodeBuddyFailure('process', 'process', {
        exitCode: outcome.exitCode, signal: outcome.signal,
      }, new Error(`process exited with code ${outcome.exitCode}, signal ${outcome.signal}`))

      let diagnostic
      const attempt = async () => {
        try {
          const outcome = await Promise.race([child.done, timeout])
          clearTimeout(timeoutTimer)
          if (outcome.exitCode !== 0) throw exitFailure(outcome)
          const answer = parseStdout(readStdout(child.collected))
          return { output: [{ type: 'text', text: answer }], stopReason: 'completed' }
        } catch (error) {
          clearTimeout(timeoutTimer)
          // Local cancellation (user abort or timeout) wins: let the seam
          // flatten it to `aborted` without a failure diagnostic.
          if (controller.signal.aborted) throw error
          const failure = error instanceof CodeBuddyFailure
            ? error
            : new CodeBuddyFailure('query-run', 'unknown', {}, error)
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

      return subprocessRunHandle({
        id: randomUUID(),
        result,
        signal: request.signal,
        onAbort,
        requestCancel,
        teardown: async () => {
          child.terminate()
          await child.waitForExit()
          await child.done.catch(() => {})
        },
      })
    },
  })
}

/**
 * Settle an out-of-process run without ever rejecting the published result.
 * @param {object} parts - Settlement inputs.
 * @returns {Promise<object>} Terminal result.
 */
function settleRunResult(parts) {
  return parts.attempt().then(
    result => parts.cancelled()
      ? { output: [], stopReason: 'aborted' }
      : result,
    () => {
      if (parts.cancelled()) return { output: [], stopReason: 'aborted' }
      const diagnostic = parts.collectDiagnostic?.()
      return {
        output: [],
        ...(diagnostic === undefined ? {} : { diagnostic }),
        stopReason: 'error',
      }
    },
  ).finally(() => {
    parts.signal.removeEventListener('abort', parts.onAbort)
  })
}

/**
 * Publish the standard external run handle.
 * @param {object} parts - Run identity and lifecycle callbacks.
 * @returns {object} External run handle.
 */
function subprocessRunHandle(parts) {
  let disposal
  return {
    id: parts.id,
    result: parts.result,
    dispose() {
      if (disposal !== undefined) return disposal
      parts.signal.removeEventListener('abort', parts.onAbort)
      parts.requestCancel()
      disposal = parts.teardown()
      return disposal
    },
  }
}
