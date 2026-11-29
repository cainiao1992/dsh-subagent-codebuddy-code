window.__ModuleLoader__.load({
  id: '@cainiao1992/dsh-subagent-codebuddy-code',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    const BASE = '/dsh-codebuddy-code'

    /* ---- copy ---------------------------------------------------------- */

    const COPY = {
      en: {
        title: 'CodeBuddy Code',
        subtitle: 'Model, authentication, permissions and CLI environment for the CodeBuddy subagent.',
        checkTitle: 'Environment check',
        checkBody: 'Resolves the CLI exactly as a delegation would: a codebuddy you already have, otherwise the one bundled with the Agent SDK.',
        checkRun: 'Check',
        checkRunning: 'Checking…',
        ready: 'Ready',
        notReady: 'Not ready',
        viaPath: 'codebuddy on PATH',
        viaBundled: 'The CLI bundled with the Agent SDK',
        unavailable: 'No usable CodeBuddy CLI was found',
        modelTitle: 'Model',
        bin: 'Executable',
        binHint: 'A command on PATH or an absolute path.',
        model: 'Default model',
        modelHint: 'Read from the CLI catalogue; reload to refresh.',
        modelRefresh: 'Reload',
        modelLoading: 'Reading the model catalogue…',
        modelEmpty: 'No models found; type an id instead.',
        modelCustom: 'Type a model id manually',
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
        title: 'CodeBuddy Code',
        subtitle: '配置 CodeBuddy 子智能体的模型、登录认证、权限与 CLI 环境。',
        checkTitle: '环境检查',
        checkBody: '按真实委派的方式解析 CLI：优先你已安装的 codebuddy，否则使用 Agent SDK 自带的 CLI。',
        checkRun: '开始检查',
        checkRunning: '检查中…',
        ready: '可用',
        notReady: '不可用',
        viaPath: '使用 PATH 中的 codebuddy',
        viaBundled: '使用 Agent SDK 自带的 CLI',
        unavailable: '未找到可用的 CodeBuddy CLI',
        modelTitle: '模型',
        bin: '可执行文件',
        binHint: 'PATH 中的命令名，或绝对路径。',
        model: '默认模型',
        modelHint: '从 CLI 模型目录读取，可点「重新读取」刷新。',
        modelRefresh: '重新读取',
        modelLoading: '正在读取模型目录…',
        modelEmpty: '未发现模型，可直接手填 id。',
        modelCustom: '手动输入模型 id',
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

    /**
     * The deployment region the CLI talks to. An empty value means the
     * variable is unset, which is how the overseas service is selected.
     */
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

    /** Reasoning-effort levels the CLI accepts for `--effort`. */
    const EFFORTS = [
      { value: 'minimal', zh: 'minimal — 最少', en: 'minimal' },
      { value: 'low', zh: 'low — 低', en: 'low' },
      { value: 'medium', zh: 'medium — 中', en: 'medium' },
      { value: 'high', zh: 'high — 高', en: 'high' },
      { value: 'xhigh', zh: 'xhigh — 很高', en: 'xhigh' },
      { value: 'max', zh: 'max — 最高', en: 'max' },
    ]

    /**
     * Auto-compact windows offered for `--autocompact`. The CLI clamps to
     * 100k-1M, so the list stays inside that range.
     */
    const CONTEXT_WINDOWS = [
      { value: '', zh: '跟随模型窗口', en: 'Model window' },
      { value: 'auto', zh: 'auto（自动）', en: 'auto' },
      { value: '200k', zh: '200k', en: '200k' },
      { value: '400k', zh: '400k', en: '400k' },
      { value: '600k', zh: '600k', en: '600k' },
      { value: '800k', zh: '800k', en: '800k' },
      { value: '1m', zh: '1m（上限）', en: '1m (maximum)' },
    ]

    /**
     * Every region the CLI distinguishes, with the credentials that region
     * actually needs. `endpoint: true` marks the two enterprise deployments
     * whose service address is customer-supplied, so an API key alone cannot
     * reach them.
     */
    const REGIONS = [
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

    /** Per-variable metadata: label copy and whether the value is a secret. */
    const AUTH_META = {
      CODEBUDDY_API_KEY: {
        zh: 'API 密钥', en: 'API key',
        zhHint: '个人开发者最常用的方式', enHint: 'The usual choice for individual developers',
        secret: true,
      },
      CODEBUDDY_AUTH_TOKEN: {
        zh: '平台令牌', en: 'Platform token',
        zhHint: '优先级最高；已有 OAuth token 时填这里', enHint: 'Highest priority; use an existing OAuth token',
        secret: true,
      },
      CODEBUDDY_BASE_URL: {
        zh: '企业服务地址', en: 'Service address',
        zhHint: '企业自定义地址，如 https://your-company.copilot.qq.com',
        enHint: 'Customer-supplied, e.g. https://your-company.copilot.qq.com',
        secret: false,
      },
      CODEBUDDY_CUSTOM_HEADERS: {
        zh: '自定义请求头', en: 'Custom headers',
        zhHint: 'Name: Value，多个用换行分隔', enHint: 'Name: Value, newline-separated',
        secret: false,
      },
    }

    /**
     * Built-in tools grouped the way a user picks them. Names come from the
     * CLI's tool reference; a name the running CLI no longer ships simply
     * never appears to the model, so the list errs on the side of coverage.
     */
    const TOOL_GROUPS = [
      { id: 'read', zh: '读取与检索', en: 'Read and search', tools: ['Read', 'NotebookRead', 'Grep', 'Glob', 'LSP', 'WebFetch', 'WebSearch'] },
      { id: 'write', zh: '文件修改', en: 'File changes', tools: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'] },
      { id: 'exec', zh: '命令执行', en: 'Commands', tools: ['Bash', 'PowerShell', 'BashOutput', 'KillShell'] },
      { id: 'delegate', zh: '子代理与工作流', en: 'Agents and workflows', tools: ['Agent', 'Workflow', 'Skill', 'SlashCommand', 'SendMessage', 'TaskCreate', 'TaskList', 'TaskGet', 'TaskUpdate', 'TaskOutput', 'TaskStop'] },
      { id: 'mcp', zh: 'MCP 与工具发现', en: 'MCP and tool discovery', tools: ['ListMcpResources', 'ReadMcpResource', 'WaitForMcpServers', 'ToolSearch', 'DeferExecuteTool'] },
      { id: 'media', zh: '生成与产物', en: 'Generation and artifacts', tools: ['ImageGen', 'VideoGen', 'Artifact', 'ArtifactControl', 'StructuredOutput'] },
      { id: 'session', zh: '会话与计划', en: 'Session and planning', tools: ['AskUserQuestion', 'AskUserForStructuredInput', 'SendUserMessage', 'ReportFindings', 'PushNotification', 'EnterPlanMode', 'ExitPlanMode'] },
      { id: 'worktree', zh: '工作树与调度', en: 'Worktrees and scheduling', tools: ['EnterWorktree', 'LeaveWorktree', 'CronCreate', 'CronList', 'CronDelete', 'TeamCreate', 'TeamDelete'] },
    ]

    const ALL_TOOLS = TOOL_GROUPS.flatMap(group => group.tools)

    /** The CLI values that mean "everything" or "nothing". */
    const TOOLS_ALL = 'default'
    const TOOLS_NONE = ''

    /**
     * Read the stored whitelist into (mode, selected names).
     * @returns an explicit value wins; any other value is a name list.
     */
    function readTools(value) {
      if (value === TOOLS_ALL) return { all: true, names: new Set(ALL_TOOLS) }
      if (value === TOOLS_NONE || value === undefined) return { all: false, names: new Set() }
      const names = value.split(',').map(n => n.trim()).filter(Boolean)
      return { all: false, names: new Set(names) }
    }

    /** Serialize a selection back into the CLI's comma-separated form. */
    function writeTools(all, names) {
      if (all) return TOOLS_ALL
      const ordered = ALL_TOOLS.filter(tool => names.has(tool))
      const extra = [...names].filter(name => !ALL_TOOLS.includes(name)).sort()
      return [...ordered, ...extra].join(',')
    }

    /** Variables in the order a region shows them. */
    const AUTH_ORDER = ['CODEBUDDY_API_KEY', 'CODEBUDDY_BASE_URL', 'CODEBUDDY_AUTH_TOKEN', 'CODEBUDDY_CUSTOM_HEADERS']

    /* ---- styles, in one place so every row shares the host rhythm ------- */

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
      mono: {
        fontFamily: 'var(--dsw-alias-font-mono, ui-monospace, SFMono-Regular, monospace)',
        fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-secondary)',
        overflowWrap: 'anywhere',
      },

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

    /* ---- helpers ------------------------------------------------------- */

    function useCopy() {
      return useMemo(() => {
        const lang = (typeof navigator !== 'undefined' && navigator.language || 'en').toLowerCase()
        return lang.startsWith('zh') ? COPY.zh : COPY.en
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

    /* ---- the model picker ----------------------------------------------- */

    /**
     * The default model, chosen from the catalogue the CLI itself reads.
     * A model the catalogue does not know can still be typed, because the
     * catalogue only lists what this machine has configured.
     */
    function ModelPicker({ t, zh, value, models, loading, onReload, onChange }) {
      const [manual, setManual] = useState(false)
      const known = models.some(model => model.id === value)
      const editing = manual || (value !== '' && !known)
      const selected = models.find(model => model.id === value)

      const describe = (model) => {
        const bits = []
        if (model.maxInputTokens) {
          const tokens = model.maxInputTokens
          bits.push(tokens >= 1_000_000 ? `${+(tokens / 1_000_000).toFixed(1)}M` : `${Math.round(tokens / 1000)}k`)
        }
        if (model.reasoning && model.efforts.length > 0) bits.push(model.efforts.join('/'))
        if (model.credits) bits.push(model.credits)
        return bits.join(' · ')
      }

      if (editing) {
        return h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('input', {
            style: S.input, value, spellCheck: false, placeholder: 'model id',
            onChange: e => onChange(e.target.value),
          }),
          h('button', {
            type: 'button', style: S.btnSmall,
            onClick: () => { setManual(false); if (!known) onChange('') },
          }, t.modelRefresh),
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
          models.map(model => h('option', { key: `${model.id}-${model.maxInputTokens ?? ''}`, value: model.id },
            describe(model) === '' ? model.name : `${model.name} — ${describe(model)}`)),
          h('option', { value: '__manual__' }, t.modelCustom),
        ),
        h('button', { type: 'button', style: S.btnSmall, onClick: onReload, disabled: loading },
          loading ? '…' : t.modelRefresh),
        selected === undefined ? null : null,
      )
    }

    /* ---- the tool picker ----------------------------------------------- */

    /**
     * A dropdown holding the built-in tools by group. Every group has a
     * checkbox that flips the whole group, and each tool has its own, so a
     * user can start broad and narrow down. The trigger shows a summary
     * instead of the raw comma list.
     */
    function ToolPicker({ t, zh, value, onChange }) {
      const [open, setOpen] = useState(false)
      const { all, names } = readTools(value)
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
          : count <= 3 ? ALL_TOOLS.filter(x => names.has(x)).join(', ')
            : t.toolsCount.replace('{n}', String(count))

      const toggleTool = (tool) => {
        const next = new Set(names)
        if (next.has(tool)) next.delete(tool)
        else next.add(tool)
        onChange(writeTools(false, next))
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
        onChange(writeTools(false, next))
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
          TOOL_GROUPS.map(group => {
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

    /* ---- the page ------------------------------------------------------ */

    function SettingsPage() {
      const t = useCopy()
      const [state, setState] = useState(null)
      const [form, setForm] = useState(null)
      const [status, setStatus] = useState({ kind: 'idle' })
      const [probe, setProbe] = useState(null)
      const [probing, setProbing] = useState(false)
      const [newKey, setNewKey] = useState('')
      const [catalog, setCatalog] = useState({ models: [], loading: true })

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

      useEffect(() => {
        let cancelled = false
        jsonFetch('/state')
          .then((body) => { if (!cancelled) { setState(body); setForm({ ...body.settings }) } })
          .catch((error) => { if (!cancelled) setStatus({ kind: 'error', message: error.message }) })
        return () => { cancelled = true }
      }, [])

      const setField = useCallback((key, value) => setForm(prev => ({ ...prev, [key]: value })), [])
      const setEnv = useCallback((key, value) => setForm((prev) => {
        const env = { ...prev.env }
        if (value === '') delete env[key]
        else env[key] = value
        return { ...prev, env }
      }), [])

      const runProbe = useCallback(async () => {
        setProbing(true)
        try { setProbe(await jsonFetch('/probe', { method: 'POST' })) }
        catch (error) { setStatus({ kind: 'error', message: error.message }) }
        finally { setProbing(false) }
      }, [])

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

      const zh = t === COPY.zh
      const region = REGIONS.find(r => r.value === (form.env[REGION_KEY] ?? '')) ?? REGIONS[0]
      // Only the credentials this region can use; the rest would be noise or,
      // for the enterprise address, unusable.
      const shownAuthKeys = AUTH_ORDER.filter(key =>
        region.required.includes(key) || region.optional.includes(key) || key === 'CODEBUDDY_CUSTOM_HEADERS')
      // The levels the selected model accepts, from the ACP catalogue. Without
      // a selection the CLI applies the model's own default, so only that
      // choice is offered.
      const pickedModel = catalog.models.find(model => model.id === form.model)
      const availableEfforts = pickedModel?.efforts ?? []
      const effortChoices = [
        { value: '', zh: '跟随模型默认', en: 'Model default' },
        ...EFFORTS.filter(item => availableEfforts.includes(item.value)),
      ]
      const reasoningHint = pickedModel === undefined ? t.reasoningHint
        : availableEfforts.length === 0 ? (zh ? '该模型不支持思考等级。' : 'This model takes no reasoning level.')
          : (zh ? `${pickedModel.name} 支持：${availableEfforts.join(' / ')}` : `${pickedModel.name} accepts ${availableEfforts.join(' / ')}`)
      const customKeys = Object.keys(form.env)
        .filter(k => k !== REGION_KEY && !AUTH_ORDER.includes(k)).sort()
      const probeOk = probe?.ready === true
      const viaText = probe === null ? null
        : probe.via === 'path' ? t.viaPath
          : probe.via === 'bundled' ? t.viaBundled : t.unavailable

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

        h(Section, { title: t.checkTitle, hint: t.checkBody },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
            h('button', { style: S.btn(false), onClick: runProbe, disabled: probing },
              probing ? t.checkRunning : t.checkRun),
            probe === null ? null : h('span', { style: S.status(probeOk) },
              h('span', { style: S.dot(probeOk) }), probeOk ? t.ready : t.notReady),
          ),
          probe === null ? null : h('div', { style: { ...S.mono, marginTop: 10 } },
            viaText,
            probe.effectiveArgv === null ? null : h('div', null, probe.effectiveArgv.join(' ')),
          ),
        ),

        h(Section, { title: t.modelTitle },
          h('div', { style: S.panel },
            h(Row, { label: t.bin, hint: t.binHint },
              h('input', {
                style: S.input, value: form.bin, spellCheck: false,
                onChange: e => setField('bin', e.target.value),
              })),
            h('div', { style: S.divider }),
            h(Row, { label: t.model, hint: t.modelHint },
              h(ModelPicker, {
                t, zh,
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
            h(Row, { label: t.context, hint: t.contextHint },
              h('select', {
                style: S.select, value: form.contextWindow ?? '',
                onChange: e => setField('contextWindow', e.target.value),
              }, CONTEXT_WINDOWS.map(item => h('option', { key: item.value || 'default', value: item.value },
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
            }, REGIONS.map(item => h('option', { key: item.value || 'default', value: item.value },
              zh ? item.zh : item.en)))),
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
                type: AUTH_META[key].secret ? 'password' : 'text',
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
          label: () => 'CodeBuddy Code',
        }, SettingsPage))
      },
    }
  },
})
