/**
 * Host-side settings surface for the CodeBuddy Code subagent provider.
 *
 * Only HTTP routing and request parsing live here. Configuration validity is
 * owned by shared.js, the CLI payload by cli.js, and the model catalogue by
 * the SDK itself, so this module stays short and has one reason to change.
 *
 * Routes (prefix: ROUTE_PREFIX):
 *   GET  /state     — settings snapshot, cli payload check, the shared enums
 *   POST /settings  — validated patch, persisted through the config editor
 *   POST /models    — the CLI's model catalogue, for the page's dropdowns
 *
 * @module @cainiao1992/dsh-subagent-codebuddy-code/settings
 */

import {
  ALL_TOOLS,
  ALLOWED_ENV_KEYS,
  CONTEXT_WINDOW_OPTIONS,
  contextWindowChoices,
  describeModel,
  EFFORT_OPTIONS,
  EDITABLE_KEYS,
  PERMISSION_MODES,
  REGIONS,
  SETTINGS_KEYS,
  SECRET_ENV_KEYS,
  TOOL_GROUPS,
  windowLabel,
  isMasked,
  maskSecret,
  checkField,
} from './shared.js'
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
  const { unstable_v2_createSession: createSession } = await import('@tencent-ai/agent-sdk')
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
 * Register the settings routes on a webServer-bearing context. Cleanup rides
 * on the surrounding effect scope (webServer loss or plugin unload).
 * @param {object} webCtx - Context whose `webServer` is available.
 * @param {object} parts - Provider hooks: current, persist, logger.
 */
export function registerSettingsRoutes(webCtx, parts) {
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
}
