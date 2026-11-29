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
export const PERMISSION_MODES = [
  'dontAsk',
  'acceptEdits',
  'auto',
  'plan',
  'bypassPermissions',
  'default',
]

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
  for (const key of ['bin', 'model', 'permissionMode', 'tools']) {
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
export async function probeEnvironment(ctx, config, signal) {
  const resolve = async (command) => {
    const started = Date.now()
    try {
      const executable = await ctx.subprocess.resolveExecutable(command, config.env, signal)
      return { command, found: true, path: executable, elapsedMs: Date.now() - started }
    } catch (error) {
      return {
        command, found: false, elapsedMs: Date.now() - started,
        reason: error instanceof Error ? error.message : String(error),
      }
    }
  }
  const [cli, npx] = await Promise.all([
    resolve(config.bin),
    config.bin === 'npx' ? Promise.resolve(undefined) : resolve('npx'),
  ])
  const via = cli.found ? 'path' : npx?.found === true ? 'npx' : undefined
  return {
    platform: process.platform,
    nodeVersion: process.version,
    cli,
    npx: npx ?? null,
    via: via ?? null,
    ready: via !== undefined,
    effectiveArgv: via === undefined ? null : [
      via === 'path' ? cli.path : npx.path,
      ...(via === 'npx' ? ['-y', '@tencent-ai/codebuddy-code'] : []),
      '--print', '--output-format', 'json',
    ],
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
