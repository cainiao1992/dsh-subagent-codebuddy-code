/**
 * Host-side settings surface for the CodeBuddy Code subagent provider.
 *
 * The Client page reads and writes through two JSON routes registered on the
 * harness `webServer`. Every write goes through the config editor, so the value
 * lands in the user's profile patch row rather than in a private file. The
 * environment probe is read-only: it resolves the CLI exactly as a delegation
 * would, so the page reports what a real run would do.
 *
 * @module @cainiao1992/dsh-subagent-codebuddy-code/settings
 */

/** Route prefix owned by this provider row. */
export const ROUTE_PREFIX = '/dsh-codebuddy-code'

/** Environment variable names the page offers for authentication. */
export const AUTH_ENV_KEYS = [
  'CODEBUDDY_API_KEY',
  'CODEBUDDY_AUTH_TOKEN',
  'CODEBUDDY_CUSTOM_HEADERS',
  'CODEBUDDY_BASE_URL',
  'CODEBUDDY_INTERNET_ENVIRONMENT',
]

/** Environment variable names the page offers for model tuning. */
export const MODEL_ENV_KEYS = [
  'CODEBUDDY_MODEL',
  'MAX_THINKING_TOKENS',
  'CODEBUDDY_AUTO_COMPACT_WINDOW',
  'CODEBUDDY_CODE_MAX_OUTPUT_TOKENS',
]

/** Permission modes the CLI accepts, with the page's ordering. */
/** Permission modes in order of how much they let an unattended child do. */
export const PERMISSION_MODES = [
  'default',
  'plan',
  'dontAsk',
  'acceptEdits',
  'auto',
  'bypassPermissions',
]

/**
 * Resolve the CLI payload bundled with the Agent SDK and the Node binary that
 * runs it. Kept here so the settings route does not depend on provider-side
 * launch state.
 * @returns {{base: string[], cwd: string, env: object} | undefined} ACP launch parts.
 */
async function sdkAcpParts() {
  const { createRequire } = await import('node:module')
  const { dirname, join } = await import('node:path')
  const { existsSync } = await import('node:fs')

  const packageRoot = (dir) => {
    let cursor = dir
    for (let depth = 0; depth < 8; depth += 1) {
      const candidate = join(cursor, 'cli', 'bin', 'codebuddy')
      if (existsSync(candidate)) return cursor
      cursor = dirname(cursor)
    }
    return undefined
  }

  // 1) Normal Node resolution from this module.
  try {
    const root = packageRoot(dirname(createRequire(import.meta.url).resolve('@tencent-ai/agent-sdk')))
    if (root !== undefined) return { base: ['node', join(root, 'cli/bin/codebuddy')], cwd: process.cwd(), env: {} }
  } catch {
    // Fall through to the layout-based probe below.
  }

  // 2) pnpm hoists the SDK as a sibling of this package under node_modules;
  // the loader may not expose it to require.resolve from inside the Host.
  let cursor = dirname(new URL(import.meta.url).pathname)
  for (let depth = 0; depth < 6; depth += 1) {
    const sibling = join(cursor, '@tencent-ai', 'agent-sdk')
    if (existsSync(join(sibling, 'cli', 'bin', 'codebuddy'))) {
      return { base: ['node', join(sibling, 'cli/bin/codebuddy')], cwd: process.cwd(), env: {} }
    }
    cursor = dirname(cursor)
  }
  return undefined
}

/**
 * Ask a short-lived ACP session for the model catalogue.
 *
 * `~/.codebuddy/models.json` lists only the user's custom models, so it cannot
 * answer "which models can I choose". The CLI exposes the real list on the
 * `session/new` reply, together with each model's context window and the
 * reasoning levels it accepts — exactly what the settings page needs.
 *
 * @param {object} parts - Resolved CLI launch and environment.
 * @param {readonly string[]} parts.base - Executable prefix (already resolved).
 * @param {string} parts.cwd - Directory the throwaway session runs in.
 * @param {object} parts.env - Explicit environment overlay.
 * @param {AbortSignal} signal - Bound on the whole exchange.
 * @returns {Promise<{models: object[], currentModelId?: string}>} Catalogue.
 */
export async function readAcpModelCatalog(partsOverride, signalOverride) {
  const parts = partsOverride ?? await sdkAcpParts()
  const signal = signalOverride
  if (parts === undefined) {
    throw new Error('the bundled CodeBuddy CLI is unavailable for the model catalogue')
  }
  const { spawn } = await import('node:child_process')
  const child = spawn(parts.base[0], [...parts.base.slice(1), '--acp', '--acp-transport', 'stdio'], {
    cwd: parts.cwd,
    env: { ...process.env, ...parts.env },
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  let settled = false
  const cleanup = () => {
    if (settled) return
    settled = true
    try { child.kill('SIGTERM') } catch { /* already gone */ }
  }
  return new Promise((resolve, reject) => {
    const frames = []
    let buffer = ''
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { child.kill('SIGTERM') } catch { /* already gone */ }
      if (error !== undefined) reject(error)
      else resolve(value)
    }
    const timer = setTimeout(() => finish(new Error('ACP model catalogue timed out')), 25_000)
    timer.unref?.()
    signal?.addEventListener('abort', () => finish(new Error('cancelled')), { once: true })

    child.on('error', error => finish(error))
    child.stdin.on('error', () => { /* the reply path reports the real failure */ })
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (line === '') continue
        try { frames.push(JSON.parse(line)) } catch { /* not a protocol frame */ }
      }
      const reply = frames.find(frame => frame.id === 2)
      if (reply === undefined) return
      const available = reply.result?.models?.availableModels
      if (!Array.isArray(available)) {
        finish(new Error('ACP reply carried no model list'))
        return
      }
      finish(undefined, {
        currentModelId: reply.result?.models?.currentModelId,
        models: available.map((model) => ({
          id: String(model.modelId),
          name: typeof model.name === 'string' && model.name !== '' ? model.name : String(model.modelId),
          credits: typeof model.description === 'string' ? model.description : undefined,
          maxInputTokens: Number.isFinite(model._meta?.maxInputTokens) ? model._meta.maxInputTokens : undefined,
          reasoning: model._meta?.supportsReasoning === true,
          efforts: Array.isArray(model._meta?.effortOptions)
            ? model._meta.effortOptions.map(option => String(option.value))
            : [],
          custom: String(model.modelId).startsWith('custom-local:'),
        })),
      })
    })

    const send = payload => child.stdin.write(`${JSON.stringify(payload)}\n`)
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } })
    // The CLI answers session/new only after initialize settles; a short delay
    // keeps the two requests from racing on older builds.
    setTimeout(() => {
      if (settled) return
      send({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: parts.cwd, mcpServers: [] } })
    }, 1_200).unref?.()
  }).finally(cleanup)
}

/**
 * Write one JSON response.
 * @param {object} res - Node response.
 * @param {number} status - HTTP status.
 * @param {unknown} body - JSON-serializable body.
 */
function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

/**
 * Read and parse a bounded JSON request body.
 * @param {object} req - Node request.
 * @returns {Promise<unknown>} Parsed body, or undefined for an empty one.
 */
async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1_000_000) throw new Error('request body is too large')
    chunks.push(chunk)
  }
  if (size === 0) return undefined
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/**
 * Reject a request that did not originate from this machine's browser session.
 * @param {object} req - Node request.
 * @returns {boolean} Whether the request is a same-origin loopback call.
 */
function isLoopback(req) {
  const address = req.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/**
 * Project the provider row config into the page's settings shape.
 * @param {object} config - Resolved provider config.
 * @returns {object} Settings payload.
 */
function settingsOf(config) {
  return {
    providerName: config.providerName,
    bin: config.bin,
    model: config.model,
    permissionMode: config.permissionMode,
    tools: config.tools,
    effort: config.effort,
    contextWindow: config.contextWindow,
    timeoutMs: config.timeoutMs,
    env: config.env,
  }
}

/**
 * Keep only the fields the page may write, with the types the provider accepts.
 * @param {unknown} body - Page payload.
 * @param {object} current - Current resolved config.
 * @returns {object} Candidate config patch.
 */
export function settingsPatch(body, current) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('settings payload must be an object')
  }
  const patch = {}
  for (const key of ['bin', 'model', 'permissionMode', 'tools', 'effort', 'contextWindow']) {
    if (body[key] === undefined) continue
    if (typeof body[key] !== 'string') throw new Error(`${key} must be a string`)
    patch[key] = body[key]
  }
  if (patch.bin !== undefined && patch.bin.length === 0) {
    throw new Error('bin must not be empty')
  }
  if (patch.permissionMode !== undefined && !PERMISSION_MODES.includes(patch.permissionMode)) {
    throw new Error(`unsupported permissionMode: ${patch.permissionMode}`)
  }
  if (body.timeoutMs !== undefined) {
    if (!Number.isSafeInteger(body.timeoutMs) || body.timeoutMs <= 0) {
      throw new Error('timeoutMs must be a positive integer')
    }
    patch.timeoutMs = body.timeoutMs
  }
  if (body.env !== undefined) {
    if (!body.env || typeof body.env !== 'object' || Array.isArray(body.env)) {
      throw new Error('env must be an object')
    }
    const env = { ...(current.env ?? {}) }
    for (const [key, value] of Object.entries(body.env)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        throw new Error(`invalid environment variable name: ${key}`)
      }
      if (value === null || value === '') delete env[key]
      else if (typeof value === 'string') env[key] = value
      else throw new Error(`environment variable ${key} must be a string`)
    }
    patch.env = env
  }
  return patch
}

/**
 * Resolve the CLI exactly as a delegation would and report the outcome.
 * @param {object} ctx - Cordis context with the subprocess seam.
 * @param {object} config - Resolved provider config.
 * @param {AbortSignal} signal - Probe cancellation.
 * @returns {Promise<object>} Probe result for the page.
 */
export async function probeEnvironment(ctx, config, signal, bundledCli) {
  const probe = async (command, label) => {
    const started = Date.now()
    try {
      const executable = await ctx.subprocess.resolveExecutable(command, config.env, signal)
      return { command: label, found: true, path: executable, elapsedMs: Date.now() - started }
    } catch (error) {
      return {
        command: label, found: false, elapsedMs: Date.now() - started,
        reason: error instanceof Error ? error.message : String(error),
      }
    }
  }

  const cli = await probe(config.bin, config.bin)

  let bundled = null
  let node = null
  if (!cli.found && bundledCli !== undefined) {
    node = await probe('node', 'node')
    bundled = {
      command: '@tencent-ai/agent-sdk', found: true, path: bundledCli, elapsedMs: 0,
    }
  } else if (!cli.found) {
    bundled = { command: '@tencent-ai/agent-sdk', found: false, elapsedMs: 0, reason: 'the package is not installed' }
  }

  const bundledReady = bundled?.found === true && node?.found === true
  return {
    platform: process.platform,
    nodeVersion: process.version,
    cli,
    node,
    bundled,
    via: cli.found ? 'path' : bundledReady ? 'bundled' : null,
    ready: cli.found || bundledReady,
    effectiveArgv: cli.found
      ? [cli.path, '--print', '--output-format', 'json']
      : bundledReady ? [node.path, bundled.path, '--print', '--output-format', 'json'] : null,
  }
}

/**
 * Register the settings routes on a webServer-bearing context.
 * @param {object} webCtx - Context whose `webServer` is available.
 * @param {object} parts - Provider hooks the routes read and write through.
 * @param {object} parts.current - Reads the live resolved config.
 * @param {Function} parts.persist - Writes a patch and resolves the new config.
 * @param {object} parts.probe - Runs the environment probe.
 * @param {Function} parts.logger - Host logger, for route diagnostics.
 * @returns {Function[]} Route disposers.
 */
export function registerSettingsRoutes(webCtx, parts) {
  const disposers = []
  const route = (path, handler) => {
    disposers.push(webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_PREFIX}${path}`,
      // Admission is checked by isLoopback below; the carrier itself verifies
      // no credentials, and the default 'required' would need an authorization
      // listener this bundle does not own.
      auth: 'anonymous',
      handler: async (req, res) => {
        if (!isLoopback(req)) {
          sendJson(res, 403, { error: 'loopback requests only' })
          return
        }
        try {
          await handler(req, res)
        } catch (error) {
          parts.logger?.('settings route %s failed: %s', path, error instanceof Error ? error.message : error)
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    })))
  }

  route('/state', async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    sendJson(res, 200, {
      settings: settingsOf(parts.current()),
      authEnvKeys: AUTH_ENV_KEYS,
      modelEnvKeys: MODEL_ENV_KEYS,
      permissionModes: PERMISSION_MODES,
    })
  })

  route('/settings', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const body = await readJson(req)
    const current = parts.current()
    const patch = settingsPatch(body, current)
    const next = await parts.persist(patch)
    sendJson(res, 200, { settings: settingsOf(next) })
  })

  route('/models', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const current = parts.current()
    const catalog = await parts.models(current)
    sendJson(res, 200, { ...catalog, currentModel: current.model })
  })

  route('/probe', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('probe timed out')), 15_000)
    try {
      sendJson(res, 200, await parts.probe(controller.signal))
    } finally {
      clearTimeout(timer)
    }
  })

  return disposers
}
