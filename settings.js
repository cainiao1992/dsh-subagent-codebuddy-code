/**
 * Host-side settings surface for the CodeBuddy Code subagent provider.
 *
 * Only HTTP routing and request parsing live here. Configuration validity is
 * owned by shared.js, the CLI payload by cli.js, and the model catalogue by
 * the SDK itself, so this module stays short and has one reason to change.
 *
 * Routes (prefix: ROUTE_PREFIX):
 *   GET  /state        — settings snapshot, cli payload check, the shared enums
 *   POST /settings     — validated patch, persisted through the config editor
 *   POST /models       — the CLI's model catalogue, for the page's dropdowns
 *   POST /login        — start the browser login flow (idempotent when logged in)
 *   GET  /login-state  — the login flow state machine, polled by the page
 *   POST /logout       — clear the CLI's cached auth token
 *
 * @module @cainiao1992/dsh-subagent-codebuddy-code/settings
 */

import { spawn } from 'node:child_process'
import {
  ALL_TOOLS,
  ALLOWED_ENV_KEYS,
  authEnvironmentFor,
  CONTEXT_WINDOW_OPTIONS,
  contextWindowChoices,
  describeModel,
  EFFORT_OPTIONS,
  EDITABLE_KEYS,
  PERMISSION_MODES,
  publicUserinfo,
  REGIONS,
  SETTINGS_KEYS,
  SECRET_ENV_KEYS,
  TOOL_GROUPS,
  windowLabel,
  withoutCredentialEnv,
  isMasked,
  maskSecret,
  checkField,
} from './shared.js'
import { readBalance, readExpiringCredits } from './billing.js'
import { loadSdkModule } from './cli.js'
import { describeBundledCli, resolveBundledCli } from './cli.js'

/** Route prefix owned by this provider row. */
export const ROUTE_PREFIX = '/dsh-codebuddy-code'

/** Write one JSON response. */
function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

/** Read and parse a bounded JSON request body. */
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
 * Best-effort platform browser open for the desktop profiles, where the
 * Host runs as a local process. Failure is expected on headless machines;
 * the page always shows the login link as the fallback.
 */
function openBrowser(url) {
  const command = process.platform === 'darwin' ? 'open'
    : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' })
    child.on('error', () => { /* binary missing or blocked; the link remains */ })
    child.unref()
  } catch {
    // Same fallback: the page link.
  }
}

/** Whether the request came from a loopback peer. */
function isLoopback(req) {
  const address = req.socket?.remoteAddress ?? ''
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

/** Project the provider config into the page's settings shape. */
function settingsOf(config) {
  const result = {}
  for (const key of SETTINGS_KEYS) result[key] = config[key]
  result.env = { ...result.env }
  for (const key of SECRET_ENV_KEYS) {
    if (result.env[key]) result.env[key] = maskSecret(result.env[key])
  }
  return result
}

/**
 * Build a validated patch from the page payload.
 *
 * Validation reuses the same field definitions as the provider, so a value
 * the provider would reject can never reach configEditor and poison the row.
 */
export function settingsPatch(body, current) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('settings payload must be an object')
  }
  const patch = {}
  for (const key of EDITABLE_KEYS) {
    if (body[key] === undefined) continue
    patch[key] = checkField(key, body[key])
  }
  if (body.env !== undefined) {
    const env = { ...(current.env ?? {}) }
    for (const [key, value] of Object.entries(body.env)) {
      if (!ALLOWED_ENV_KEYS.has(key)) {
        throw new Error(`environment variable is not allowed: ${key}`)
      }
      if (value === null || value === '') { delete env[key]; continue }
      if (isMasked(value) && SECRET_ENV_KEYS.has(key)) continue // unchanged
      if (typeof value !== 'string') throw new Error(`environment variable ${key} must be a string`)
      env[key] = value
    }
    patch.env = checkField('env', env)
  }
  return patch
}

/**
 * Read the model catalogue through the SDK's own session API.
 *
 * `supportedModels()` only projects id and name; the raw catalogue carries
 * the context window, effort levels and credits the settings page needs.
 * Using the SDK also removes the hand-written JSON-RPC framing, its fixed
 * 1.2s race and its unread stderr pipe.
 */
export async function readModelCatalog(signal, env) {
  const { unstable_v2_createSession: createSession } = await loadSdkModule()
  const { path } = resolveBundledCli()
  const session = createSession({
    cwd: process.cwd(),
    pathToCodeBuddyCode: path,
    env: env ?? {},
  })
  // The route owns the timeout through its signal; the session only reacts to it.
  const onAbort = () => { session.close?.().catch(() => {}) }
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const raw = await session.getAvailableModelsRaw()
    return {
      // The page cannot import shared.js, so each model ships render-ready:
      // the blurb line, its window label and the clamp ladder filtered to
      // the model's own ceiling. Fields the page never reads stay unshipped.
      models: raw.map(model => {
        const maxInputTokens = Number.isFinite(model.maxInputTokens) ? model.maxInputTokens : undefined
        const efforts = Array.isArray(model.reasoning?.supportedEfforts)
          ? model.reasoning.supportedEfforts.map(String)
          : []
        return {
          id: String(model.id),
          name: typeof model.name === 'string' && model.name !== '' ? model.name : String(model.id),
          efforts,
          describe: describeModel({ maxInputTokens, efforts, credits: typeof model.credits === 'string' ? model.credits : undefined }),
          maxWindow: maxInputTokens ? windowLabel(maxInputTokens) : undefined,
          windowChoices: contextWindowChoices(maxInputTokens),
        }
      }),
    }
  } finally {
    signal?.removeEventListener('abort', onAbort)
    try { await session.close?.() } catch { /* already closed */ }
  }
}

/**
 * Read the signed-in account through the SDK, in a throwaway query session.
 *
 * Fail-soft by design: the account block is a nice-to-have on the settings
 * page, so any failure — not logged in, rate limited, SDK absent — becomes
 * `{ ok: false, error }` instead of a broken request. The raw token is never
 * returned; only its source and expiry are projected.
 * @param {object} env - The configured environment overlay (region etc.).
 * @param {AbortSignal} signal - Bound on the whole exchange.
 * @returns {Promise<object>} Account projection.
 */
export async function readAccount(env, signal) {
  let session
  try {
    const mod = await loadSdkModule()
    const { path } = resolveBundledCli()
    session = mod.unstable_v2_createSession({
      cwd: process.cwd(),
      pathToCodeBuddyCode: path,
      env: { ...process.env, ...env },
    })
    // The account block rides on the initialize handshake, which is protocol
    // setup between the CLI and its gateway — not a model call. This probe is
    // free, unlike a query() turn, so it works even while rate limited.
    const transport = await session.transport()
    const response = await transport.sendControlRequest({ subtype: 'initialize' })
    const account = response.account ?? {}
    const uid = typeof account.uid === 'string' ? account.uid : undefined
    const token = typeof account.token === 'string' ? account.token : undefined
    if ((uid === undefined || token === undefined) && account.userNickname === undefined) {
      return { ok: false, reason: 'not-signed-in', error: 'the CLI reports no signed-in account' }
    }
    const result = {
      ok: true,
      nickname: typeof account.userNickname === 'string' ? account.userNickname : undefined,
      userName: typeof account.userName === 'string' ? account.userName : undefined,
      type: typeof account.type === 'string' ? account.type : undefined,
    }
    // The credits balance lives on the official billing endpoint, not in the
    // SDK. The handshake token authorizes the read and stays inside the Host.
    if (uid !== undefined && token !== undefined) {
      const [balance, expiring] = await Promise.all([
        readBalance({ token, uid }, signal),
        readExpiringCredits({ token, uid }, signal),
      ])
      result.balance = balance
      result.expiringCredits = expiring.ok ? { ok: true, remaining: expiring.remaining } : expiring
    } else {
      result.balance = { ok: false, reason: 'unavailable', error: 'the handshake carried no billing credentials' }
    }
    return result
  } catch (error) {
    // Project the common cases into something the page can explain: quota
    // resets on its own, while 401 means the login itself is the problem.
    const raw = error instanceof Error ? error.message : String(error)
    if (/401|sign in|login/i.test(raw)) {
      return { ok: false, reason: 'not-signed-in', error: raw.slice(0, 200) }
    }
    if (/429|频率限制|rate limit/i.test(raw)) {
      return { ok: false, reason: 'rate-limited', error: raw.slice(0, 200) }
    }
    return { ok: false, error: raw.slice(0, 200) }
  }
}

/**
 * Register the settings routes on a webServer-bearing context. Cleanup rides
 * on the surrounding effect scope (webServer loss or plugin unload).
 * @param {object} webCtx - Context whose `webServer` is available.
 * @param {object} parts - Provider hooks: current, persist, logger.
 */
export function registerSettingsRoutes(webCtx, parts) {
  // One browser-login flow at a time, kept in memory: the CLI caches the
  // token in the system keyring, so nothing here needs persistence. The
  // SDK exposes no lighter status probe (Query.accountInfo needs a full
  // session), so authenticate's idempotent early return IS the status
  // query — the page's login button doubles as "check who is logged in".
  const login = {
    state: 'idle', authUrl: undefined, userinfo: undefined,
    error: undefined, errorType: undefined,
  }

  /** Authenticate/logout parameters for the currently configured region. */
  const authOptions = () => {
    const current = parts.current()
    return {
      ...authEnvironmentFor(current.env.CODEBUDDY_INTERNET_ENVIRONMENT ?? '', current.env),
      // Browser login must not see stored credentials: they would make the
      // CLI report an env-authenticated account instead of opening a browser.
      env: withoutCredentialEnv(current.env),
      pathToCodebuddyCode: resolveBundledCli().path,
    }
  }

  const loginState = () => ({
    state: login.state,
    ...(login.authUrl === undefined ? {} : { authUrl: login.authUrl }),
    ...(login.userinfo === undefined ? {} : { userinfo: login.userinfo }),
    ...(login.error === undefined ? {} : { error: login.error }),
    ...(login.errorType === undefined ? {} : { errorType: login.errorType }),
  })

  // Not awaited by the route: the page polls /login-state instead, so the
  // HTTP request never sits open for the SDK's 5-minute login window. The
  // flow cannot be cancelled from outside (the SDK offers no handle), so a
  // stuck flow simply reaches its own timeout and settles as an error.
  async function runLogin() {
    try {
      const { unstable_v2_authenticate: authenticate } = await loadSdkModule()
      const { userinfo } = await authenticate({
        ...authOptions(),
        onAuthUrl: async (authState) => {
          login.state = 'awaiting'
          login.authUrl = authState.authUrl
          openBrowser(authState.authUrl)
        },
      })
      login.state = 'success'
      login.authUrl = undefined
      login.userinfo = publicUserinfo(userinfo)
    } catch (error) {
      login.state = 'error'
      login.authUrl = undefined
      login.error = error instanceof Error ? error.message : String(error)
      login.errorType = error?.name === 'AuthenticationError' ? String(error.type) : undefined
      parts.logger?.('browser login failed: %s', login.error)
    }
  }

  const route = (path, handler) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: `${ROUTE_PREFIX}${path}`,
      // Admission is checked below; the default 'required' would need an
      // authorization listener this bundle does not own.
      auth: 'anonymous',
      handler: async (req, res) => {
        if (!isLoopback(req)) {
          sendJson(res, 403, { error: 'loopback requests only' })
          return
        }
        // A cross-site form cannot send this content type, so it doubles as a
        // write guard for the one route that mutates state.
        if (path === '/settings' && !/^application\/json(?:;|$)/i.test(req.headers?.['content-type'] ?? '')) {
          sendJson(res, 415, { error: 'application/json required' })
          return
        }
        try {
          await handler(req, res)
        } catch (error) {
          parts.logger?.('settings route %s failed: %s', path,
            error instanceof Error ? (error.stack ?? error.message) : String(error))
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    }))
  }

  route('/state', async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    sendJson(res, 200, {
      settings: settingsOf(parts.current()),
      cli: describeBundledCli(),
      permissionModes: PERMISSION_MODES,
      regions: REGIONS,
      toolGroups: TOOL_GROUPS,
      efforts: EFFORT_OPTIONS,
      // Full ladder, unfiltered; /models carries per-model filtered choices.
      contextWindows: CONTEXT_WINDOW_OPTIONS,
      allTools: ALL_TOOLS,
      secretEnvKeys: [...SECRET_ENV_KEYS],
    })
  })

  route('/settings', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const patch = settingsPatch(await readJson(req), parts.current())
    // Validate the merged result before persisting: a rejected value must
    // never land in the profile patch and break the next activation.
    const next = await parts.persist(patch)
    sendJson(res, 200, { settings: settingsOf(next) })
  })

  route('/account', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('timed out')), 30_000)
    try {
      sendJson(res, 200, await parts.account(parts.current().env, controller.signal))
    } finally {
      clearTimeout(timer)
    }
  })

  route('/models', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('timed out')), 30_000)
    try {
      const catalog = await readModelCatalog(controller.signal, parts.current().env)
      sendJson(res, 200, catalog)
    } finally {
      clearTimeout(timer)
    }
  })

  route('/login', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    if (login.state === 'starting' || login.state === 'awaiting') {
      sendJson(res, 409, { error: 'a login flow is already running' })
      return
    }
    login.state = 'starting'
    login.authUrl = undefined
    login.error = undefined
    login.errorType = undefined
    sendJson(res, 200, loginState())
    void runLogin()
  })

  route('/login-state', async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    sendJson(res, 200, loginState())
  })

  route('/logout', async (req, res) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    try {
      const { unstable_v2_logout: logout } = await loadSdkModule()
      await logout(authOptions())
      login.state = 'idle'
      login.userinfo = undefined
      sendJson(res, 200, { ok: true })
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) })
    }
  })
}
