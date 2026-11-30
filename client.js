/**
 * Browser half of the CodeBuddy Code settings page.
 *
 * The DSH Client loader runs this file as a single factory — `require` only
 * reaches host-provided modules (react, locale), so everything stays in one
 * file, organized into numbered sections:
 *
 *   1. copy       — all page wording, en/zh side by side
 *   2. data       — local constants (region key, per-mode copy, auth rows)
 *   3. styles     — the S table; every rule uses a --dsw-alias token
 *   4. helpers    — useCopy, jsonFetch, Row, Section
 *   5. pickers    — ModelPicker, ToolPicker (the two stateful dropdowns)
 *   6. page       — SettingsPage: section order, then the save footer
 *
 * The Host computes; this file renders. /state ships the enums and the CLI
 * payload check, /models ships each model's blurb, window label and its
 * ceiling-filtered context-window choices — the page never re-derives them.
 * A new setting means: one row in shared.js FIELDS, one COPY pair here, one
 * Row in section 6.
 */
window.__ModuleLoader__.load({
  id: '@cainiao1992/dsh-subagent-codebuddy-code',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    /** Route prefix shared with settings.js. */
    const BASE = '/dsh-codebuddy-code'

    /* ---- 1. copy ------------------------------------------------------- */

    const COPY = {
      // 每个键都成对出现：en 与 zh 同序。新增键时两份都要加。
      en: {
        title: 'CodeBuddy 子智能体',
        subtitle: 'Model, authentication, permissions and CLI environment for the CodeBuddy subagent.',
        cliBroken: 'The CodeBuddy CLI payload is missing; reinstall the bundle before delegating.',
        accountTitle: 'Account',
        accountHint: 'Read from the CLI login.',
        accountNone: 'Not signed in, or the CLI could not be started.',
        accountRetry: '…',
        modelTitle: 'Model',
        model: 'Default model',
        modelHint: 'Read from the CLI catalogue; reload to refresh.',
        modelRefresh: 'Reload',
        modelLoading: 'Reading the model catalogue…',
        modelEmpty: 'No models found; type an id instead.',
        modelCustom: 'Type a model id manually',
        modelBack: 'Back to list',
        modelDefault: 'CLI default model',
        reasoning: 'Thinking budget',
        reasoningHint: 'Passed as --effort.',
        context: 'Context window',
        contextHint: 'Passed as --autocompact; the CLI clamps to 100k–1M.',
        region: 'Region',
        getKey: 'Get a key',
        authHintEndpoint: 'This region also needs the enterprise service address, otherwise requests cannot reach it.',
        authTitle: 'Login and authentication',
        authHint: 'Passed to the child process. Non-interactive runs always use CODEBUDDY_API_KEY.',
        authMethod: 'Login method',
        authMethodHint: 'How the child obtains credentials; exactly one method is active.',
        methodEnv: 'Environment variables',
        methodBrowser: 'Browser login',
        browserLogin: 'Browser sign-in',
        loginNone: 'Not signed in — click Browser sign-in.',
        accountRateLimited: 'Rate limited right now; the status will be available after the window resets.',
        logout: 'Log out',
        loginStarting: 'Starting the login…',
        loginAwaiting: 'Finish the login in your browser; the CLI stores the token and the child picks it up.',
        loginOpen: 'Open the login page',
        loginFailed: 'Login failed',
        envInactive: 'Stored environment credentials are kept but inactive while browser login is selected.',
        envTitle: 'Environment variables',
        envHint: 'Extra variables for the CLI process.',
        envAdd: 'Add',
        envEmpty: 'No extra variables.',
        permTitle: 'Permissions and limits',
        permission: 'Permission mode',
        permissionHint: 'How unattended runs treat file and command access.',
        tools: 'Native tool whitelist',
        toolsHint: 'What the child may do on its own. Everything is enabled by default.',
        toolsAll: 'All built-in tools',
        toolsNone: 'No built-in tools',
        toolsCount: '{n} tools selected',
        toolsSelectAll: 'Select all',
        toolsSelectNone: 'Select none',
        timeout: 'Run timeout',
        timeoutUnit: 'ms',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        remove: 'Remove',
        loading: 'Loading…',
      },
      zh: {
        title: 'CodeBuddy 子智能体',
        subtitle: '配置 CodeBuddy 子智能体的模型、登录认证、权限与 CLI 环境。',
        cliBroken: '未找到 CodeBuddy CLI 载荷；重新安装本插件前委派任务会失败。',
        accountTitle: '账户',
        accountHint: '读取自 CLI 登录态。',
        accountNone: '未登录，或 CLI 未能启动。',
        accountRetry: '…',
        modelTitle: '模型',
        model: '默认模型',
        modelHint: '从 CLI 模型目录读取，可点「重新读取」刷新。',
        modelRefresh: '重新读取',
        modelLoading: '正在读取模型目录…',
        modelEmpty: '未发现模型，可直接手填 id。',
        modelCustom: '手动输入模型 id',
        modelBack: '返回列表',
        modelDefault: 'CLI 默认模型',
        reasoning: '思考等级',
        reasoningHint: 'Passed as --effort.',
        context: '上下文大小',
        contextHint: 'Passed as --autocompact; the CLI clamps to 100k–1M.',
        region: '服务区域',
        getKey: '获取密钥',
        authHintEndpoint: '该区域还需填写企业服务地址，否则请求无法指向企业服务。',
        authTitle: '🔐 登录认证',
        authHint: '注入子进程；非交互模式始终使用 CODEBUDDY_API_KEY。',
        authMethod: '登录方式',
        authMethodHint: '子任务获取凭据的方式；两种方式同时只有一个生效。',
        methodEnv: '环境变量',
        methodBrowser: '浏览器登录',
        browserLogin: '浏览器登录',
        loginNone: '未登录——点击「浏览器登录」开始。',
        accountRateLimited: '当前处于限流窗口，暂无法查询登录状态；窗口重置后自动恢复。',
        logout: '退出登录',
        loginStarting: '正在启动登录…',
        loginAwaiting: '请在浏览器中完成登录；token 由 CLI 自动保存，子任务直接使用。',
        loginOpen: '打开登录页',
        loginFailed: '登录失败',
        envInactive: '浏览器登录模式下，已保存的环境变量凭据保留但未启用。',
        envTitle: '环境变量',
        envHint: '为 CLI 进程追加的变量。',
        envAdd: '添加',
        envEmpty: '暂无额外变量。',
        permTitle: '权限与限制',
        permission: '权限模式',
        permissionHint: '无人值守运行时如何对待文件与命令访问。',
        tools: '原生工具白名单',
        toolsHint: '子任务可自行使用的工具；默认全部启用。',
        toolsAll: '全部内置工具',
        toolsNone: '不使用内置工具',
        toolsCount: '已选 {n} 个工具',
        toolsSelectAll: '全选',
        toolsSelectNone: '全不选',
        timeout: '运行超时',
        timeoutUnit: '毫秒',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        remove: '删除',
        loading: '加载中…',
      },
    }

    /* ---- 2. data ------------------------------------------------------- */

    /** The env key that selects the deployment region. */
    const REGION_KEY = 'CODEBUDDY_INTERNET_ENVIRONMENT'

    /**
     * What each permission mode lets an unattended child do. The wording
     * matters more than usual here: a delegated task runs with no one to
     * answer a prompt, so "asks first" means "refused".
     */
    const PERMISSION_COPY = {
      default: {
        zh: 'default — 需要授权时直接拒绝（最安全）',
        en: 'default — refuse anything needing approval (safest)',
        zhHint: '子任务无人值守：涉及写入或命令会被拒绝，只能读。',
        enHint: 'Unattended: writes and commands are refused, leaving read-only work.',
      },
      plan: {
        zh: 'plan — 只做计划，不落地执行',
        en: 'plan — plan only, no execution',
        zhHint: '返回一份方案，不改文件、不跑命令。',
        enHint: 'Returns a plan without changing files or running commands.',
      },
      dontAsk: {
        zh: 'dontAsk — 只跑已预授权的，其余拒绝',
        en: 'dontAsk — run pre-approved actions only',
        zhHint: '配合 permissions.allow 白名单使用；其余直接拒绝。',
        enHint: 'Pair with a permissions.allow list; everything else is refused.',
      },
      acceptEdits: {
        zh: 'acceptEdits — 自动接受文件修改（默认）',
        en: 'acceptEdits — accept file edits (default)',
        zhHint: '可读写文件；执行命令仍需授权，会被拒绝。',
        enHint: 'Reads and writes files; running commands still needs approval and is refused.',
      },
      auto: {
        zh: 'auto — 由分类器逐个判定',
        en: 'auto — let the classifier decide',
        zhHint: '减少打断，但保留安全边界；判定由 CLI 完成。',
        enHint: 'Fewer refusals while keeping a safety boundary; the CLI decides.',
      },
      bypassPermissions: {
        zh: 'bypassPermissions — 跳过绝大多数审批（危险）',
        en: 'bypassPermissions — skip nearly all approval (risky)',
        zhHint: '子任务将以你的用户权限读写文件、执行命令，仅用于可信任务。',
        enHint: 'The child reads, writes and runs commands as you; trusted tasks only.',
      },
    }

    /** Login methods offered by the page; values are the FIELDS.authMethod enum. */
    const AUTH_METHODS = [
      { value: 'env', zh: '环境变量', en: 'Environment variables' },
      { value: 'browser', zh: '浏览器登录', en: 'Browser login' },
    ]

    /** Wording for the SDK's AuthenticationError types. */
    const AUTH_ERROR_COPY = {
      timeout: { zh: '登录超时（5 分钟），请重试。', en: 'The login window timed out (5 minutes); try again.' },
      cancelled: { zh: '登录流程已被取消。', en: 'The login flow was cancelled.' },
      network_error: { zh: '登录过程出现网络错误。', en: 'A network error occurred during login.' },
      invalid_method: { zh: '当前区域或登录方式不受支持。', en: 'This region or login method is not supported.' },
      auth_failed: { zh: '认证失败。', en: 'Authentication failed.' },
    }

    /** Per-variable metadata: label copy. Masking follows the Host's
     *  secretEnvKeys from /state, so the page never re-declares secrets. */
    const AUTH_META = {
      CODEBUDDY_API_KEY: {
        zh: 'API 密钥', en: 'API key',
        zhHint: '个人开发者最常用的方式', enHint: 'The usual choice for individual developers',
      },
      CODEBUDDY_AUTH_TOKEN: {
        zh: '平台令牌', en: 'Platform token',
        zhHint: '优先级最高；已有 OAuth token 时填这里', enHint: 'Highest priority; use an existing OAuth token',
      },
      CODEBUDDY_BASE_URL: {
        zh: '企业服务地址', en: 'Service address',
        zhHint: '企业自定义地址，如 https://your-company.copilot.qq.com',
        enHint: 'Customer-supplied, e.g. https://your-company.copilot.qq.com',
      },
      CODEBUDDY_CUSTOM_HEADERS: {
        zh: '自定义请求头', en: 'Custom headers',
        zhHint: 'Name: Value，多个用换行分隔', enHint: 'Name: Value, newline-separated',
      },
    }

    /** The CLI values that mean "everything" or "nothing". */
    const TOOLS_ALL = 'default'
    const TOOLS_NONE = ''

    /**
     * Read the stored whitelist into (mode, selected names).
     * @returns an explicit value wins; any other value is a name list.
     */
    function readTools(value, allTools) {
      if (value === TOOLS_ALL) return { all: true, names: new Set(allTools) }
      if (value === TOOLS_NONE || value === undefined) return { all: false, names: new Set() }
      const names = value.split(',').map(n => n.trim()).filter(Boolean)
      return { all: false, names: new Set(names) }
    }

    /**
     * Serialize a selection back into the CLI's comma-separated form. The
     * Host parses the same grammar in index.js toolList; the client loader
     * cannot share modules across halves, so this stays a mirrored copy.
     */
    function writeTools(all, names, allTools) {
      if (all) return TOOLS_ALL
      const ordered = allTools.filter(tool => names.has(tool))
      const extra = [...names].filter(name => !allTools.includes(name)).sort()
      return [...ordered, ...extra].join(',')
    }

    /** Variables in the order a region shows them. */
    const AUTH_ORDER = ['CODEBUDDY_API_KEY', 'CODEBUDDY_BASE_URL', 'CODEBUDDY_AUTH_TOKEN', 'CODEBUDDY_CUSTOM_HEADERS']

    /* ---- 3. styles ----------------------------------------------------- */

    const S = {
      page: {
        display: 'flex', flexDirection: 'column', gap: 24,
        maxWidth: 620, color: 'var(--dsw-alias-label-primary)',
      },
      head: { display: 'flex', flexDirection: 'column', gap: 4 },
      title: { fontSize: 15, fontWeight: 600, lineHeight: '22px' },
      subtitle: { fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' },

      section: { display: 'flex', flexDirection: 'column', gap: 2 },
      sectionTitle: { fontSize: 13, fontWeight: 600, lineHeight: '20px', marginBottom: 2 },
      sectionHint: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)', marginBottom: 8 },

      // A field is a two-column row: label on the left, control on the right.
      field: {
        display: 'grid', gridTemplateColumns: 'minmax(150px, 244px) minmax(0, 1fr)',
        alignItems: 'start', gap: 18, padding: '9px 0',
      },
      labelCol: { display: 'flex', flexDirection: 'column', gap: 1, paddingTop: 6, minWidth: 0, overflow: 'hidden' },
      label: { fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-primary)' },
      labelMono: {
        fontFamily: 'var(--dsw-font-mono)', fontSize: 10.5, lineHeight: '16px',
        letterSpacing: '-0.01em', color: 'var(--dsw-alias-label-secondary)',
        width: '100%', minWidth: 0,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      },
      hint: { fontSize: 12, lineHeight: '17px', color: 'var(--dsw-alias-label-tertiary)' },
      required: { marginLeft: 2, color: 'var(--dsw-alias-state-error-primary)' },

      input: {
        font: 'inherit', fontSize: 13, lineHeight: '20px',
        width: '100%', boxSizing: 'border-box', height: 32, padding: '0 10px',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l4)',
        borderRadius: 'var(--dsw-radius-sm)',
        outline: 'none',
        boxShadow: '0 1px 1px rgba(0,0,0,0.03)',
      },
      select: {
        font: 'inherit', fontSize: 13, lineHeight: '20px',
        width: '100%', boxSizing: 'border-box', height: 32, padding: '0 8px',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l4)',
        borderRadius: 'var(--dsw-radius-sm)',
        outline: 'none', cursor: 'pointer',
        boxShadow: '0 1px 1px rgba(0,0,0,0.03)',
      },

      // The gray panel groups the fields of one section, as host pages do.
      panel: {
        display: 'flex', flexDirection: 'column',
        padding: '2px 16px',
        borderRadius: 'var(--dsw-radius-md)',
        background: 'var(--dsw-alias-bg-module-platform)',
      },
      divider: { height: 0.5, background: 'var(--dsw-alias-border-l2)' },

      status: (ok) => ({
        display: 'inline-flex', alignItems: 'center', gap: 6,
        fontSize: 12, lineHeight: '18px',
        color: ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)',
      }),
      dot: (ok) => ({
        width: 6, height: 6, borderRadius: 999, flex: 'none',
        background: ok ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)',
      }),
      btn: (primary) => ({
        font: 'inherit', fontSize: 13, lineHeight: '20px',
        height: 32, padding: '0 14px', borderRadius: 'var(--dsw-radius-md)',
        cursor: 'pointer',
        color: primary ? 'var(--dsw-alias-label-on-color)' : 'var(--dsw-alias-label-primary)',
        background: primary ? 'var(--dsw-alias-button-primary-fill)' : 'var(--dsw-alias-bg-layer-2)',
        border: primary ? '0.5px solid transparent' : '0.5px solid var(--dsw-alias-border-l4)',
      }),
      btnSmall: {
        font: 'inherit', fontSize: 12, lineHeight: '18px', whiteSpace: 'nowrap',
        height: 26, padding: '0 10px', borderRadius: 'var(--dsw-radius-sm)',
        flex: 'none', cursor: 'pointer', color: 'var(--dsw-alias-label-secondary)',
        background: 'transparent', border: '0.5px solid var(--dsw-alias-border-l4)',
      },
      footer: { display: 'flex', alignItems: 'center', gap: 12, paddingTop: 4 },
      error: {
        fontSize: 12, lineHeight: '18px',
        color: 'var(--dsw-alias-state-error-primary)', overflowWrap: 'anywhere',
      },
    }

    /* ---- 4. helpers ----------------------------------------------------- */

    function useCopy() {
      return useMemo(() => {
        const lang = ((typeof navigator !== 'undefined' && navigator.language) || 'en').toLowerCase()
        return lang.startsWith('zh') ? { t: COPY.zh, zh: true } : { t: COPY.en, zh: false }
      }, [])
    }

    async function jsonFetch(path, init) {
      const response = await fetch(`${BASE}${path}`, {
        headers: { 'content-type': 'application/json' }, ...init,
      })
      const text = await response.text()
      let body
      try { body = text === '' ? undefined : JSON.parse(text) } catch { body = undefined }
      if (!response.ok) throw new Error(body?.error ?? `HTTP ${response.status}`)
      return body
    }

    /**
     * One label/control row. The hint belongs to the label column so every
     * control keeps the same vertical position down the panel.
     */
    function Row({ label, hint, mono, required, children }) {
      return h('div', { style: S.field },
        h('div', { style: S.labelCol },
          h('div', { style: mono ? S.labelMono : S.label, title: mono ? label : undefined },
            label,
            required ? h('span', { style: S.required }, '*') : null,
          ),
          hint ? h('div', { style: S.hint }, hint) : null,
        ),
        h('div', { style: { paddingTop: 2 } }, children),
      )
    }

    function Section({ title, hint, children }) {
      return h('section', { style: S.section },
        h('div', { style: S.sectionTitle }, title),
        hint ? h('div', { style: S.sectionHint }, hint) : null,
        children,
      )
    }

    /* ---- 5. pickers ----------------------------------------------------- */

    /**
     * The default model, chosen from the catalogue the CLI itself reads.
     * A model the catalogue does not know can still be typed, because the
     * catalogue only lists what this machine has configured.
     */
    function ModelPicker({ t, value, models, loading, onReload, onChange }) {
      const [manual, setManual] = useState(false)
      const known = models.some(model => model.id === value)
      const editing = manual || (value !== '' && !known)

      if (editing) {
        return h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('input', {
            style: S.input, value, spellCheck: false, placeholder: 'model id',
            onChange: e => onChange(e.target.value),
          }),
          h('button', {
            type: 'button', style: S.btnSmall,
            onClick: () => { setManual(false); if (!known) onChange('') },
          }, t.modelBack),
        )
      }

      return h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
        h('select', {
          style: S.select, value,
          onChange: e => {
            if (e.target.value === '__manual__') { setManual(true); return }
            onChange(e.target.value)
          },
        },
          h('option', { value: '' }, loading ? t.modelLoading : models.length === 0 ? t.modelEmpty : t.modelDefault),
          models.map(model => h('option', { key: `${model.id}-${model.maxWindow ?? ''}`, value: model.id },
            model.describe ? `${model.name} — ${model.describe}` : model.name)),
          h('option', { value: '__manual__' }, t.modelCustom),
        ),
        h('button', { type: 'button', style: S.btnSmall, onClick: onReload, disabled: loading },
          loading ? '…' : t.modelRefresh),
      )
    }

    /**
     * A dropdown holding the built-in tools by group. Every group has a
     * checkbox that flips the whole group, and each tool has its own, so a
     * user can start broad and narrow down. The trigger shows a summary
     * instead of the raw comma list.
     */
    function ToolPicker({ t, zh, value, allTools, toolGroups, onChange }) {
      const [open, setOpen] = useState(false)
      const { all, names } = readTools(value, allTools)
      const ref = React.useRef(null)

      // A click outside the popover closes it, the way the host menus behave.
      useEffect(() => {
        if (!open) return undefined
        const onDown = (event) => {
          if (ref.current !== null && !ref.current.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const count = names.size
      const summary = all ? t.toolsAll
        : count === 0 ? t.toolsNone
          : count <= 3 ? allTools.filter(x => names.has(x)).join(', ')
            : t.toolsCount.replace('{n}', String(count))

      const toggleTool = (tool) => {
        const next = new Set(names)
        if (next.has(tool)) next.delete(tool)
        else next.add(tool)
        onChange(writeTools(false, next, allTools))
      }

      const groupState = (group) => {
        const picked = group.tools.filter(tool => names.has(tool)).length
        return picked === 0 ? 'none' : picked === group.tools.length ? 'all' : 'some'
      }

      const toggleGroup = (group) => {
        const next = new Set(names)
        const state = groupState(group)
        for (const tool of group.tools) {
          if (state === 'all') next.delete(tool)
          else next.add(tool)
        }
        onChange(writeTools(false, next, allTools))
      }

      return h('div', { ref, style: { position: 'relative' } },
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('button', {
            type: 'button',
            style: { ...S.select, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, textAlign: 'start' },
            onClick: () => setOpen(value => !value),
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
          },
            h('span', { style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, summary),
            h('span', { style: { flex: 'none', color: 'var(--dsw-alias-label-tertiary)', fontSize: 10 } }, open ? '▲' : '▼'),
          ),
          h('button', {
            type: 'button', style: S.btnSmall,
            onClick: () => onChange(all ? TOOLS_NONE : TOOLS_ALL),
          }, all ? t.toolsSelectNone : t.toolsSelectAll),
        ),
        open ? h('div', {
          style: {
            position: 'absolute', zIndex: 20, insetInlineStart: 0, top: 'calc(100% + 4px)',
            width: '100%', maxHeight: 320, overflowY: 'auto',
            padding: '6px 0',
            background: 'var(--dsw-alias-bg-overlay)',
            border: '1px solid var(--dsw-alias-border-l4)',
            borderRadius: 'var(--dsw-radius-sm)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
          },
          role: 'listbox', 'aria-multiselectable': true,
        },
          toolGroups.map(group => {
            const state = groupState(group)
            return h('div', { key: group.id },
              h('label', {
                key: `${group.id}-h`,
                style: {
                  display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px',
                  cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  color: 'var(--dsw-alias-label-primary)',
                  borderTop: '0.5px solid var(--dsw-alias-border-l2)',
                },
              },
                h('input', {
                  type: 'checkbox',
                  checked: state === 'all',
                  ref: node => { if (node !== null) node.indeterminate = state === 'some' },
                  onChange: () => toggleGroup(group),
                }),
                h('span', { style: { flex: 1 } }, zh ? group.zh : group.en),
                h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-tertiary)', fontWeight: 400 } },
                  `${group.tools.filter(x => names.has(x)).length}/${group.tools.length}`),
              ),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 12px', padding: '2px 12px 8px 34px' } },
                group.tools.map(tool => h('label', {
                  key: tool,
                  style: { display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontSize: 12, color: 'var(--dsw-alias-label-secondary)' },
                },
                  h('input', { type: 'checkbox', checked: names.has(tool), onChange: () => toggleTool(tool) }),
                  h('span', { style: { fontFamily: 'var(--dsw-font-mono)', fontSize: 11 } }, tool),
                )),
              ),
            )
          }),
        ) : null,
      )
    }

    /* ---- 6. page -------------------------------------------------------- */

    function SettingsPage() {
      const { t, zh } = useCopy()
      const [state, setState] = useState(null)
      const [form, setForm] = useState(null)
      const [status, setStatus] = useState({ kind: 'idle' })
      const [newKey, setNewKey] = useState('')
      const [catalog, setCatalog] = useState({ models: [], loading: true })
      const [account, setAccount] = useState(null)
      const [login, setLogin] = useState({ state: 'idle' })

      const loadModels = useCallback(async () => {
        setCatalog(prev => ({ ...prev, loading: true }))
        try {
          const body = await jsonFetch('/models', { method: 'POST' })
          setCatalog({ models: body.models ?? [], loading: false })
        } catch {
          setCatalog({ models: [], loading: false })
        }
      }, [])

      useEffect(() => { void loadModels() }, [loadModels])

      const loadAccount = useCallback(async () => {
        try { setAccount(await jsonFetch('/account', { method: 'POST' })) }
        catch (error) { setAccount({ ok: false, error: error.message }) }
      }, [])
      useEffect(() => { void loadAccount() }, [loadAccount])

      useEffect(() => {
        let cancelled = false
        jsonFetch('/state')
          .then((body) => { if (!cancelled) { setState(body); setForm({ ...body.settings }) } })
          .catch((error) => { if (!cancelled) setStatus({ kind: 'error', message: error.message }) })
        return () => { cancelled = true }
      }, [])

      // Restore the last known login state (Host memory), then poll only
      // while a flow runs; idle/success/error are terminal for the UI.
      useEffect(() => {
        let cancelled = false
        jsonFetch('/login-state').then((body) => { if (!cancelled) setLogin(body) }).catch(() => {})
        return () => { cancelled = true }
      }, [])
      useEffect(() => {
        if (login.state !== 'starting' && login.state !== 'awaiting') return undefined
        const timer = setInterval(() => {
          jsonFetch('/login-state').then((body) => {
            setLogin(body)
            if (body.state === 'success') loadAccount()
          }).catch(() => {})
        }, 1500)
        return () => clearInterval(timer)
      }, [login.state])

      const setField = useCallback((key, value) => setForm(prev => ({ ...prev, [key]: value })), [])
      const setEnv = useCallback((key, value) => setForm((prev) => {
        const env = { ...prev.env }
        if (value === '') delete env[key]
        else env[key] = value
        return { ...prev, env }
      }), [])

      const startLogin = async () => {
        try {
          setLogin(await jsonFetch('/login', { method: 'POST' }))
        } catch {
          // Another flow may be running (409): adopt its current state.
          jsonFetch('/login-state').then(setLogin).catch(() => {})
        }
      }
      const doLogout = async () => {
        try {
          await jsonFetch('/logout', { method: 'POST' })
          setLogin({ state: 'idle' })
        } catch (error) {
          setLogin({ state: 'error', error: error.message })
        }
        loadAccount()
      }

      const save = useCallback(async () => {
        setStatus({ kind: 'saving' })
        try {
          const body = await jsonFetch('/settings', { method: 'POST', body: JSON.stringify(form) })
          setForm({ ...body.settings })
          setStatus({ kind: 'saved' })
        } catch (error) { setStatus({ kind: 'error', message: error.message }) }
      }, [form])

      if (form === null || state === null) {
        return h('div', { style: S.page },
          h('div', { style: S.subtitle }, status.kind === 'error' ? status.message : t.loading))
      }

      const region = (state.regions ?? []).find(r => r.value === (form.env[REGION_KEY] ?? '')) ?? { required: [], optional: [] }
      const secretEnvKeys = new Set(state.secretEnvKeys ?? [])
      // Only the credentials this region can use; the rest would be noise or,
      // for the enterprise address, unusable.
      const shownAuthKeys = AUTH_ORDER.filter(key =>
        region.required.includes(key) || region.optional.includes(key) || key === 'CODEBUDDY_CUSTOM_HEADERS')
      // The levels the selected model accepts, from the ACP catalogue. Without
      // a selection the CLI applies the model's own default, so only that
      // choice is offered.
      const pickedModel = catalog.models.find(model => model.id === form.model)
      const availableEfforts = pickedModel?.efforts ?? []
      const effortOptions = state.efforts ?? []
      const effortChoices = [
        ...effortOptions.filter(item => item.value === ''),
        ...effortOptions.filter(item => availableEfforts.includes(item.value)),
      ]
      const reasoningHint = pickedModel === undefined ? t.reasoningHint
        : availableEfforts.length === 0 ? (zh ? '该模型不支持思考等级。' : 'This model takes no reasoning level.')
          : (zh ? `${pickedModel.name} 支持：${availableEfforts.join(' / ')}` : `${pickedModel.name} accepts ${availableEfforts.join(' / ')}`)
      // The Host filters the clamp ladder to the selected model's ceiling, so
      // a 960k model never shows 1m; without a picked model the full ladder.
      const windowChoices = pickedModel?.windowChoices ?? (state.contextWindows ?? [])
      const windowHint = pickedModel?.maxWindow
        ? (zh ? `${pickedModel.name} 最大输入 ${pickedModel.maxWindow}` : `${pickedModel.name} accepts up to ${pickedModel.maxWindow}`)
        : t.contextHint
      const authMethod = form.authMethod ?? 'env'
      // Status comes from the free account probe; the browser flow's own state
      // only takes precedence while a flow is actually running or just ended.
      const authStatus = (() => {
        if (login.state === 'starting') return { busy: true, text: t.loginStarting }
        if (login.state === 'awaiting') return { busy: true, text: t.loginAwaiting }
        if (login.state === 'success') return { ok: true }
        if (login.state === 'error') {
          return { error: AUTH_ERROR_COPY[login.errorType]?.[zh ? 'zh' : 'en'] ?? login.error ?? t.loginFailed }
        }
        if (account === null) return { busy: true, text: t.loading }
        if (account.ok) return { ok: true }
        if (account.reason === 'not-signed-in') return { text: t.loginNone }
        if (account.reason === 'rate-limited') return { text: t.accountRateLimited }
        return { error: account.error }
      })()
      const signedIn = authStatus.ok === true
      const browserControl = h('div', {
        style: { display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' },
      },
        // Mutually exclusive: signed in shows Log out, not signed in shows
        // Browser sign-in. The status text sits beside whichever button is up.
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          signedIn
            ? h('button', {
              type: 'button', style: S.btnSmall, onClick: doLogout,
            }, t.logout)
            : h('button', {
              type: 'button', style: S.btnSmall, onClick: startLogin,
              disabled: login.state === 'starting' || login.state === 'awaiting',
            }, login.state === 'starting' || login.state === 'awaiting' ? '…' : t.browserLogin),
          authStatus.ok
            ? (authStatus.text
              ? h('span', { style: S.status(true) }, h('span', { style: S.dot(true) }, null), authStatus.text)
              : null)
            : h('span', { style: authStatus.error ? S.error : S.hint }, authStatus.text),
        ),
        login.state === 'awaiting' && login.authUrl ? h('a', {
          href: login.authUrl, target: '_blank', rel: 'noreferrer noopener',
          style: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-link)', wordBreak: 'break-all' },
        }, `${t.loginOpen}: ${login.authUrl}`) : null,
        login.state === 'awaiting' ? h('div', { style: S.hint }, t.loginAwaiting) : null,
      )
      const storedCredentials = (state.secretEnvKeys ?? []).some(key => form.env[key])
      const customKeys = Object.keys(form.env)
        .filter(k => k !== REGION_KEY && !AUTH_ORDER.includes(k)).sort()
      const addKey = () => {
        const key = newKey.trim()
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
          setStatus({ kind: 'error', message: 'Invalid environment variable name' })
          return
        }
        if (!(key in form.env)) setEnv(key, '')
        setNewKey('')
      }

      return h('div', { style: S.page },
        h('div', { style: S.head },
          h('div', { style: S.title }, t.title),
          h('div', { style: S.subtitle }, t.subtitle),
        ),

        // A broken install otherwise surfaces only in the host log.
        state.cli?.ok === false
          ? h('div', { style: { ...S.error, whiteSpace: 'pre-wrap' } }, `${t.cliBroken}\n${state.cli.error}`)
          : null,

        h(Section, { title: t.accountTitle, hint: t.accountHint },
          account === null ? h('div', { style: S.hint }, t.loading)
            : !account.ok ? h('div', { style: { ...S.hint, color: 'var(--dsw-alias-state-error-primary)' } }, account.error)
              : h('div', { style: S.panel },
                  h(Row, { label: zh ? '昵称' : 'Nickname' }, h('div', { style: S.label }, account.nickname ?? '—')),
                  h('div', { style: S.divider }),
                  h(Row, { label: zh ? '类型' : 'Type' }, h('div', { style: S.label }, account.type ?? '—')),
                  account?.balance?.ok === true ? [
                    h('div', { key: 'balance-d', style: S.divider }),
                    h(Row, { key: 'balance', label: zh ? '积分余额' : 'Credit balance' },
                      h('div', { style: S.label },
                        zh
                          ? `${Math.floor(account.balance.remaining)} / ${Math.floor(account.balance.total)}（已用 ${Math.floor(account.balance.used)} 积分）`
                          : `${Math.floor(account.balance.remaining)} / ${Math.floor(account.balance.total)} (used ${Math.floor(account.balance.used)} credits)`)),
                  ] : null,
                  account?.expiringCredits?.ok === true ? [
                    h('div', { key: 'expiring-d', style: S.divider }),
                    h(Row, { key: 'expiring', label: zh ? '72 小时内到期' : 'Expiring in 72h' },
                      h('div', { style: S.label }, `${Math.floor(account.expiringCredits.remaining)}${zh ? ' 积分' : ' credits'}`)),
                  ] : null,
                )),

        h(Section, { title: t.modelTitle },
          h('div', { style: S.panel },
            h(Row, { label: t.model, hint: t.modelHint },
              h(ModelPicker, {
                t,
                value: form.model,
                models: catalog.models,
                loading: catalog.loading,
                onReload: loadModels,
                onChange: next => setField('model', next),
              })),
            h('div', { style: S.divider }),
            h(Row, { label: t.reasoning, hint: reasoningHint },
              h('select', {
                style: S.select, value: form.effort ?? '',
                onChange: e => setField('effort', e.target.value),
              }, effortChoices.map(item => h('option', { key: item.value || 'default', value: item.value },
                zh ? item.zh : item.en)))),
            h('div', { style: S.divider }),
            h(Row, { label: t.context, hint: windowHint },
              h('select', {
                style: S.select, value: form.contextWindow ?? '',
                onChange: e => setField('contextWindow', e.target.value),
              }, windowChoices.map(item => h('option', { key: item.value || 'default', value: item.value },
                zh ? item.zh : item.en)))),
          ),
        ),

        h(Section, {
          title: t.authTitle,
          hint: region.endpoint ? t.authHintEndpoint : t.authHint,
        },
          h('div', { style: S.panel },
            // Region first: it decides which service the credentials below are
            // talking to, and the CLI reads it as an ordinary environment
            // variable, so it writes into the same map.
            h(Row, {
              label: t.region,
              hint: region[zh ? 'zhHint' : 'enHint'],
            }, h('select', {
              style: S.select,
              value: form.env[REGION_KEY] ?? '',
              onChange: e => setEnv(REGION_KEY, e.target.value),
            }, (state.regions ?? []).map(item => h('option', { key: item.value || 'default', value: item.value },
              zh ? item.zh : item.en)))),
            h('div', { style: S.divider }),
            h(Row, { label: t.authMethod, hint: t.authMethodHint },
              h('select', {
                style: S.select, value: authMethod,
                onChange: e => setField('authMethod', e.target.value),
              }, AUTH_METHODS.map(item => h('option', { key: item.value, value: item.value },
                zh ? item.zh : item.en)))),
            ...(authMethod === 'browser' ? [
              h('div', { key: 'browser-d', style: S.divider }),
              h(Row, { key: 'browser', label: t.browserLogin }, browserControl),
              storedCredentials
                ? h('div', { key: 'browser-hint', style: { ...S.hint, padding: '6px 0 2px' } }, t.envInactive)
                : null,
            ] : [
              ...shownAuthKeys.map(key => [
                h('div', { key: `${key}-d`, style: S.divider }),
                h(Row, {
                  key,
                  label: AUTH_META[key][zh ? 'zh' : 'en'],
                  mono: false,
                  required: region.required.includes(key),
                  hint: AUTH_META[key][zh ? 'zhHint' : 'enHint'],
                }, h('input', {
                  style: S.input,
                  type: secretEnvKeys.has(key) ? 'password' : 'text',
                  spellCheck: false, autoComplete: 'off', placeholder: '—',
                  value: form.env[key] ?? '',
                  onChange: e => setEnv(key, e.target.value),
                })),
              ]),
              // Where the key for this region comes from, when the platform
              // publishes one. Enterprise deployments have no self-service page.
              region.keysUrl === null ? null : [
                h('div', { key: 'keys-d', style: S.divider }),
                h('div', { key: 'keys', style: { ...S.field, gridTemplateColumns: 'minmax(150px, 244px) minmax(0, 1fr)' } },
                  h('div', { style: { ...S.labelCol, paddingTop: 6 } }, h('div', { style: S.label }, t.getKey)),
                  h('div', { style: { paddingTop: 6 } },
                    h('a', {
                      href: region.keysUrl, target: '_blank', rel: 'noreferrer noopener',
                      style: { fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-link)', wordBreak: 'break-all' },
                    }, region.keysUrl)),
                ),
              ],
            ]),
          ),
        ),

        h(Section, { title: t.envTitle, hint: t.envHint },
          h('div', { style: S.panel },
            customKeys.length === 0
              ? h('div', { style: { ...S.hint, padding: '10px 0' } }, t.envEmpty)
              : customKeys.map((key, index) => [
                index === 0 ? null : h('div', { key: `${key}-d`, style: S.divider }),
                h('div', { key, style: { ...S.field, gridTemplateColumns: 'minmax(140px, 190px) minmax(0, 1fr) auto' } },
                  h('div', { style: { ...S.labelCol, paddingTop: 7 } },
                    h('div', { style: S.labelMono }, key)),
                  h('input', {
                    style: S.input, value: form.env[key] ?? '', spellCheck: false,
                    onChange: e => setEnv(key, e.target.value),
                  }),
                  h('button', {
                    style: { ...S.btnSmall, marginTop: 3 },
                    onClick: () => setForm(prev => {
                      const env = { ...prev.env }
                      delete env[key]
                      return { ...prev, env }
                    }),
                  }, t.remove),
                ),
              ]),
            h('div', { style: S.divider }),
            h('div', { style: { display: 'flex', gap: 8, padding: '8px 0' } },
              h('input', {
                style: { ...S.input, fontFamily: 'var(--dsw-alias-font-mono, monospace)' },
                placeholder: 'CODEBUDDY_…', spellCheck: false, value: newKey,
                onChange: e => setNewKey(e.target.value),
                onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); addKey() } },
              }),
              h('button', { style: S.btnSmall, onClick: addKey }, t.envAdd),
            ),
          ),
        ),

        h(Section, { title: t.permTitle },
          h('div', { style: S.panel },
            h(Row, {
              label: t.permission,
              hint: PERMISSION_COPY[form.permissionMode ?? 'default']?.[zh ? 'zhHint' : 'enHint'] ?? t.permissionHint,
            },
              h('select', {
                style: S.select, value: form.permissionMode,
                onChange: e => setField('permissionMode', e.target.value),
              }, state.permissionModes.map(mode => h('option', { key: mode, value: mode },
                PERMISSION_COPY[mode]?.[zh ? 'zh' : 'en'] ?? mode)))),
            h('div', { style: S.divider }),
            h(Row, { label: t.tools, hint: t.toolsHint },
              h(ToolPicker, {
                t, zh,
                value: form.tools,
                allTools: state.allTools,
                toolGroups: state.toolGroups,
                onChange: next => setField('tools', next),
              })),
            h('div', { style: S.divider }),
            h(Row, { label: t.timeout },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                h('input', {
                  style: S.input, type: 'number', min: 1, step: 1000,
                  value: form.timeoutMs,
                  onChange: e => setField('timeoutMs', Number(e.target.value)),
                }),
                h('span', { style: { ...S.hint, whiteSpace: 'nowrap', flex: 'none' } }, t.timeoutUnit),
              )),
          ),
        ),

        h('div', { style: S.footer },
          h('button', { style: S.btn(true), onClick: save, disabled: status.kind === 'saving' },
            status.kind === 'saving' ? t.saving : t.save),
          status.kind === 'saved' ? h('span', { style: S.status(true) },
            h('span', { style: S.dot(true) }), t.saved) : null,
          status.kind === 'error' ? h('span', { style: S.error }, status.message) : null,
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'subagent-codebuddy-code',
          order: 45,
          label: () => 'CodeBuddy 子智能体',
        }, SettingsPage))
      },
    }
  },
})
