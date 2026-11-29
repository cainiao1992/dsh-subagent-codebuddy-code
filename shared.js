/**
 * Shared, dependency-free definitions used by both the Host half and the
 * browser half of this bundle.
 *
 * Everything here is plain data: no SDK import, no Node-only module, so the
 * browser factory can require the same module the Host uses. Keeping the
 * enums in one place is what stops "the page offers a value the provider
 * rejects" from recurring when a field is added.
 *
 * Sections:
 *   1. enums        — permission modes, efforts, context windows
 *   2. regions      — deployment regions and the credentials each needs
 *   3. env keys     — the allowlist the child may receive
 *   4. tools        — the built-in tool groups
 *   5. fields       — the configuration schema and its validation
 *
 * @module @cainiao1992/dsh-subagent-codebuddy-code/shared
 */

/** Permission modes, ordered by how much an unattended child may do. */
export const PERMISSION_MODES = [
  'default',
  'plan',
  'dontAsk',
  'acceptEdits',
  'auto',
  'bypassPermissions',
]

/** Reasoning levels accepted by `--effort`. */
export const EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** Reasoning levels with display labels, including the model default. */
export const EFFORT_OPTIONS = [
  { value: '', zh: '跟随模型默认', en: 'Model default' },
  { value: 'minimal', zh: 'minimal — 最少', en: 'minimal' },
  { value: 'low', zh: 'low — 低', en: 'low' },
  { value: 'medium', zh: 'medium — 中', en: 'medium' },
  { value: 'high', zh: 'high — 高', en: 'high' },
  { value: 'xhigh', zh: 'xhigh — 很高', en: 'xhigh' },
  { value: 'max', zh: 'max — 最高', en: 'max' },
]

/**
 * Auto-compact windows offered by the settings page, with labels. The CLI
 * clamps the value to 100k–1M, so the list stays inside that range. Step
 * entries carry their token counts so the ceiling filter (and the
 * exact-ceiling rule in contextWindowChoices) works on numbers instead of
 * re-parsing the '400k' strings.
 */
export const CONTEXT_WINDOW_OPTIONS = [
  { value: '', zh: '跟随模型窗口', en: 'Model window', tokens: null },
  { value: 'auto', zh: 'auto（自动）', en: 'auto', tokens: null },
  { value: '200k', zh: '200k', en: '200k', tokens: 200_000 },
  { value: '400k', zh: '400k', en: '400k', tokens: 400_000 },
  { value: '600k', zh: '600k', en: '600k', tokens: 600_000 },
  { value: '800k', zh: '800k', en: '800k', tokens: 800_000 },
  { value: '1m', zh: '1m（上限）', en: '1m (maximum)', tokens: 1_000_000 },
]

/** Human label for a token count, matching CONTEXT_WINDOW_OPTIONS style. */
export function windowLabel(tokens) {
  return tokens >= 1_000_000
    ? `${+(tokens / 1_000_000).toFixed(1)}m`
    : `${Math.round(tokens / 1000)}k`
}

/**
 * Window choices for one model, in the value/label shape the page renders.
 *
 * The fixed steps are the CLI's clamp ladder, but each model has its own
 * ceiling: a 960k model must not offer 1m, because the CLI would clamp the
 * request to the model window anyway and the option would be a lie. When the
 * ceiling falls between two steps, the exact ceiling is appended so the
 * model's real maximum stays selectable.
 * @param {number|undefined} maxInputTokens - The selected model's ceiling.
 * @returns {Array<{value: string, zh: string, en: string, tokens: number|null}>} Filtered choices.
 */
export function contextWindowChoices(maxInputTokens) {
  const base = CONTEXT_WINDOW_OPTIONS.filter(option => option.tokens === null)
  const fixed = CONTEXT_WINDOW_OPTIONS.filter(option => option.tokens !== null)
  if (!Number.isFinite(maxInputTokens) || maxInputTokens <= 0) {
    return [...base, ...fixed]
  }
  const usable = fixed.filter(option => option.tokens <= maxInputTokens)
  const exact = fixed.every(option => option.tokens !== maxInputTokens)
    && maxInputTokens >= 100_000
    ? [{ value: windowLabel(maxInputTokens), zh: windowLabel(maxInputTokens), en: windowLabel(maxInputTokens), tokens: maxInputTokens }]
    : []
  return [...base, ...usable, ...exact]
}

/**
 * One-line catalogue blurb for a model — window label, effort levels and
 * credit multiplier, joined the way the settings dropdown shows them. The
 * page cannot import this module, so the Host precomputes it into /models.
 * @param {{maxInputTokens?: number, efforts?: string[], credits?: string}} model
 * @returns {string} '' when the model carries none of the three.
 */
export function describeModel(model) {
  const bits = []
  if (model.maxInputTokens) bits.push(windowLabel(model.maxInputTokens))
  if (model.efforts?.length) bits.push(model.efforts.join('/'))
  if (model.credits) bits.push(model.credits)
  return bits.join(' · ')
}

/**
 * Deployment regions and the credentials each one actually needs. An empty
 * value means the variable is unset, which is the overseas default.
 */
export const REGIONS = [
  {
    value: '',
    zh: '海外版（默认）', en: 'Overseas (default)',
    zhHint: '不设置，连接海外服务', enHint: 'Unset: connects to the overseas service',
    keysUrl: 'https://www.codebuddy.ai/profile/keys',
    endpoint: false,
    required: ['CODEBUDDY_API_KEY'],
    optional: ['CODEBUDDY_AUTH_TOKEN'],
  },
  {
    value: 'internal',
    zh: '中国版', en: 'China',
    zhHint: '连接中国区服务', enHint: 'Connects to the China region',
    keysUrl: 'https://copilot.tencent.com/profile/',
    endpoint: false,
    required: ['CODEBUDDY_API_KEY'],
    optional: ['CODEBUDDY_AUTH_TOKEN'],
  },
  {
    value: 'ioa',
    zh: 'iOA 版', en: 'iOA',
    zhHint: '连接腾讯 iOA 内网服务', enHint: 'Connects to the Tencent iOA intranet',
    keysUrl: 'https://tencent.sso.copilot.tencent.com/profile/keys',
    endpoint: false,
    required: ['CODEBUDDY_API_KEY'],
    optional: ['CODEBUDDY_AUTH_TOKEN'],
  },
  {
    value: 'cloudhosted',
    zh: '专享版', en: 'Dedicated',
    zhHint: '连接腾讯代运维的企业实例', enHint: 'Connects to a Tencent-operated enterprise instance',
    keysUrl: null,
    endpoint: true,
    required: ['CODEBUDDY_API_KEY', 'CODEBUDDY_BASE_URL'],
    optional: ['CODEBUDDY_AUTH_TOKEN'],
  },
  {
    value: 'selfhosted',
    zh: '私有化部署', en: 'Self-hosted',
    zhHint: '连接客户自建的企业服务', enHint: 'Connects to a customer-run enterprise service',
    keysUrl: null,
    endpoint: true,
    required: ['CODEBUDDY_API_KEY', 'CODEBUDDY_BASE_URL'],
    optional: ['CODEBUDDY_AUTH_TOKEN'],
  },
]

/** Environment variable shown in the authentication section. */
export const AUTH_ENV_KEYS = [
  'CODEBUDDY_API_KEY',
  'CODEBUDDY_AUTH_TOKEN',
  'CODEBUDDY_CUSTOM_HEADERS',
  'CODEBUDDY_BASE_URL',
  'CODEBUDDY_INTERNET_ENVIRONMENT',
]

/** Environment variable shown in the model section. */
export const MODEL_ENV_KEYS = [
  'MAX_THINKING_TOKENS',
  'CODEBUDDY_AUTO_COMPACT_WINDOW',
  'CODEBUDDY_CODE_MAX_OUTPUT_TOKENS',
]

/**
 * Only these variables may be written to the child process environment.
 *
 * A permissive name check is not enough: `NODE_OPTIONS=--require=...`,
 * `LD_PRELOAD` and `DYLD_INSERT_LIBRARIES` execute code before the CLI runs,
 * and `PATH` can redirect which binary the SDK launches. Restricting to the
 * documented CodeBuddy namespace plus the one model-tuning variable closes
 * that path without needing an ever-growing denial list.
 */
export const ALLOWED_ENV_KEYS = new Set([
  ...AUTH_ENV_KEYS,
  ...MODEL_ENV_KEYS,
  'CODEBUDDY_MODEL',
])

/**
 * Credential variables that authenticate the child. In browser-login mode
 * these are blanked (see withoutCredentialEnv); the same set is also the
 * list whose values are masked in the settings page.
 */
export const CREDENTIAL_ENV_KEYS = [
  'CODEBUDDY_API_KEY',
  'CODEBUDDY_AUTH_TOKEN',
]

/** Keys whose values must never be echoed back to the settings page. */
export const SECRET_ENV_KEYS = new Set(CREDENTIAL_ENV_KEYS)

/** Mask a secret, keeping only a short suffix for recognition. */
export function maskSecret(value) {
  if (typeof value !== 'string' || value === '') return ''
  const suffix = value.slice(-4)
  return `••••${suffix}`
}

/**
 * Map a configured region to the SDK's authenticate/logout parameters. The
 * region is a REGIONS value; anything outside the list is a configuration
 * error, since a hand-edited row would otherwise silently point the login
 * flow at the wrong service.
 * @param {string} region - REGIONS.value (empty string = overseas default).
 * @param {Record<string, string>} env - The provider env row.
 * @returns {{environment: string} | {endpoint: string}}
 */
export function authEnvironmentFor(region, env) {
  if (region === 'selfhosted') {
    const endpoint = env.CODEBUDDY_BASE_URL
    if (!endpoint) {
      throw new Error('CODEBUDDY_BASE_URL must be configured for the self-hosted region')
    }
    return { endpoint }
  }
  const environments = { '': 'external', internal: 'internal', ioa: 'ioa', cloudhosted: 'cloudhosted' }
  const environment = environments[region]
  if (environment === undefined) throw new Error(`unknown region for browser login: ${region}`)
  return { environment }
}

/**
 * A copy of env with the credential variables blanked. Browser login must
 * not see the stored credentials, and an empty string also overrides any
 * value inherited from the Host's own process environment (the CLI treats
 * an empty value as unset).
 */
export function withoutCredentialEnv(env) {
  const filtered = { ...env }
  for (const key of CREDENTIAL_ENV_KEYS) filtered[key] = ''
  return filtered
}

/**
 * Project SDK userinfo for the settings page. The token must never leave
 * the Host, so only the display fields are carried across.
 */
export function publicUserinfo(userinfo) {
  if (userinfo === undefined || userinfo === null) return undefined
  return {
    userId: String(userinfo.userId ?? ''),
    userName: String(userinfo.userName ?? ''),
    userNickname: String(userinfo.userNickname ?? ''),
    enterprise: typeof userinfo.enterprise === 'string' ? userinfo.enterprise : undefined,
  }
}

/** Whether a string is a masked value produced by maskSecret. */
export function isMasked(value) {
  return typeof value === 'string' && value.startsWith('••••')
}

/**
 * Built-in tools grouped by purpose. A name the running CLI no longer ships
 * simply never appears to the model, so coverage is harmless.
 */
export const TOOL_GROUPS = [
  { id: 'read', zh: '读取与检索', en: 'Read and search', tools: ['Read', 'NotebookRead', 'Grep', 'Glob', 'LSP', 'WebFetch', 'WebSearch'] },
  { id: 'write', zh: '文件修改', en: 'File changes', tools: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'] },
  { id: 'exec', zh: '命令执行', en: 'Commands', tools: ['Bash', 'PowerShell', 'BashOutput', 'KillShell'] },
  { id: 'delegate', zh: '子代理与工作流', en: 'Agents and workflows', tools: ['Agent', 'Workflow', 'Skill', 'SlashCommand', 'SendMessage', 'TaskCreate', 'TaskList', 'TaskGet', 'TaskUpdate', 'TaskOutput', 'TaskStop'] },
  { id: 'mcp', zh: 'MCP 与工具发现', en: 'MCP and tool discovery', tools: ['ListMcpResources', 'ReadMcpResource', 'WaitForMcpServers', 'ToolSearch', 'DeferExecuteTool'] },
  { id: 'media', zh: '生成与产物', en: 'Generation and artifacts', tools: ['ImageGen', 'VideoGen', 'Artifact', 'ArtifactControl', 'StructuredOutput'] },
  { id: 'session', zh: '会话与计划', en: 'Session and planning', tools: ['AskUserQuestion', 'AskUserForStructuredInput', 'SendUserMessage', 'ReportFindings', 'PushNotification', 'EnterPlanMode', 'ExitPlanMode'] },
  { id: 'worktree', zh: '工作树与调度', en: 'Worktrees and scheduling', tools: ['EnterWorktree', 'LeaveWorktree', 'CronCreate', 'CronList', 'CronDelete', 'TeamCreate', 'TeamDelete'] },
]

/** All grouped tools, in display order. */
export const ALL_TOOLS = TOOL_GROUPS.flatMap(group => group.tools)

/**
 * The single source of truth for provider configuration.
 *
 * `type` drives validation; `editable` drives both the settings projection
 * and the patch filter. Adding a field means adding one row here, not four
 * parallel edits across the Host and the browser.
 */
export const FIELDS = {
  providerName: { type: 'string', default: 'codebuddy-code', editable: false, nonEmpty: true },
  authMethod: { type: 'string', default: 'env', editable: true, enum: ['env', 'browser'] },
  model: { type: 'string', default: '', editable: true },
  permissionMode: { type: 'string', default: 'acceptEdits', editable: true, enum: PERMISSION_MODES, nonEmpty: true },
  tools: { type: 'string', default: 'default', editable: true },
  effort: { type: 'string', default: '', editable: true, enum: ['', ...EFFORTS] },
  contextWindow: { type: 'string', default: '', editable: true, pattern: /^(auto|\d+[kKmM]?)$/ },
  modelEnv: { type: 'string', default: '', editable: false },
  timeoutMs: { type: 'integer', default: 600_000, editable: true, min: 1, max: 2_147_483_647 },
  env: { type: 'dictionary', default: {}, editable: true },
}

/** Fields the settings page is allowed to write. */
export const EDITABLE_KEYS = Object.keys(FIELDS).filter(key => FIELDS[key].editable)

/**
 * Fields the settings page can read. Identical to EDITABLE_KEYS today; the
 * separate name keeps the read and write surfaces free to diverge.
 */
export const SETTINGS_KEYS = EDITABLE_KEYS

/** Validate one candidate value against a field definition. */
export function checkField(name, value) {
  const spec = FIELDS[name]
  if (spec === undefined) throw new Error(`unknown configuration field: ${name}`)
  if (spec.type === 'string') {
    if (typeof value !== 'string') throw new Error(`${name} must be a string`)
    if (spec.nonEmpty && value.length === 0) throw new Error(`${name} must not be empty`)
    if (spec.enum !== undefined && !spec.enum.includes(value)) {
      throw new Error(`unsupported ${name}: ${value}`)
    }
    if (spec.pattern !== undefined && value !== '' && !spec.pattern.test(value)) {
      throw new Error(`invalid ${name}: ${value}`)
    }
  } else if (spec.type === 'integer') {
    if (!Number.isSafeInteger(value) || value < spec.min || value > spec.max) {
      throw new Error(`${name} must be an integer between ${spec.min} and ${spec.max}`)
    }
  } else if (spec.type === 'dictionary') {
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.values(value).some(item => typeof item !== 'string')) {
      throw new Error(`${name} must be a string dictionary`)
    }
  }
  return value
}

/** Resolve a raw config row into the complete provider config. */
export function resolveConfig(raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const config = {}
  for (const [name, spec] of Object.entries(FIELDS)) {
    config[name] = checkField(name, value[name] ?? spec.default)
  }
  return config
}
