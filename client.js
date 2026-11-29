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
        checkBody: 'Resolves the CLI exactly as a delegation would: codebuddy on PATH first, then npx.',
        checkRun: 'Check',
        checkRunning: 'Checking…',
        ready: 'Ready',
        notReady: 'Not ready',
        viaPath: 'codebuddy on PATH',
        viaNpx: 'npx -y @tencent-ai/codebuddy-code',
        unavailable: 'Neither codebuddy nor npx was found',
        modelTitle: 'Model',
        bin: 'Executable',
        binHint: 'A command on PATH or an absolute path.',
        model: 'Default model',
        modelHint: 'Leave empty to use the CLI default.',
        reasoning: 'Thinking budget',
        reasoningHint: 'MAX_THINKING_TOKENS',
        context: 'Context window',
        contextHint: 'CODEBUDDY_AUTO_COMPACT_WINDOW',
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
        toolsHint: 'Empty disables every built-in tool. Comma-separated names, or “default”.',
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
        checkBody: '按真实委派的方式解析 CLI：优先 PATH 中的 codebuddy，其次 npx。',
        checkRun: '开始检查',
        checkRunning: '检查中…',
        ready: '可用',
        notReady: '不可用',
        viaPath: '使用 PATH 中的 codebuddy',
        viaNpx: '使用 npx -y @tencent-ai/codebuddy-code',
        unavailable: 'codebuddy 与 npx 均未找到',
        modelTitle: '模型',
        bin: '可执行文件',
        binHint: 'PATH 中的命令名，或绝对路径。',
        model: '默认模型',
        modelHint: '留空则使用 CLI 默认模型。',
        reasoning: '思考等级',
        reasoningHint: 'MAX_THINKING_TOKENS',
        context: '上下文大小',
        contextHint: 'CODEBUDDY_AUTO_COMPACT_WINDOW',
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
        toolsHint: '留空则禁用全部内置工具；逗号分隔的工具名，或 “default”。',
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
        font: 'inherit', fontSize: 12, lineHeight: '18px',
        height: 26, padding: '0 10px', borderRadius: 'var(--dsw-radius-sm)',
        cursor: 'pointer', color: 'var(--dsw-alias-label-secondary)',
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

    /* ---- the page ------------------------------------------------------ */

    function SettingsPage() {
      const t = useCopy()
      const [state, setState] = useState(null)
      const [form, setForm] = useState(null)
      const [status, setStatus] = useState({ kind: 'idle' })
      const [probe, setProbe] = useState(null)
      const [probing, setProbing] = useState(false)
      const [newKey, setNewKey] = useState('')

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
      const customKeys = Object.keys(form.env)
        .filter(k => k !== REGION_KEY && !AUTH_ORDER.includes(k)).sort()
      const probeOk = probe?.ready === true
      const viaText = probe === null ? null
        : probe.via === 'path' ? t.viaPath
          : probe.via === 'npx' ? t.viaNpx : t.unavailable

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
              h('input', {
                style: S.input, value: form.model, spellCheck: false, placeholder: '—',
                onChange: e => setField('model', e.target.value),
              })),
            h('div', { style: S.divider }),
            h(Row, { label: t.reasoning, hint: t.reasoningHint },
              h('input', {
                style: S.input, inputMode: 'numeric', placeholder: '—',
                value: form.env.MAX_THINKING_TOKENS ?? '',
                onChange: e => setEnv('MAX_THINKING_TOKENS', e.target.value),
              })),
            h('div', { style: S.divider }),
            h(Row, { label: t.context, hint: t.contextHint },
              h('input', {
                style: S.input, inputMode: 'numeric', placeholder: '—',
                value: form.env.CODEBUDDY_AUTO_COMPACT_WINDOW ?? '',
                onChange: e => setEnv('CODEBUDDY_AUTO_COMPACT_WINDOW', e.target.value),
              })),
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
            h(Row, { label: t.permission, hint: t.permissionHint },
              h('select', {
                style: S.select, value: form.permissionMode,
                onChange: e => setField('permissionMode', e.target.value),
              }, state.permissionModes.map(mode => h('option', { key: mode, value: mode }, mode)))),
            h('div', { style: S.divider }),
            h(Row, { label: t.tools, hint: t.toolsHint },
              h('input', {
                style: S.input, value: form.tools, spellCheck: false, placeholder: '—',
                onChange: e => setField('tools', e.target.value),
              })),
            h('div', { style: S.divider }),
            h(Row, { label: t.timeout },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
                h('input', {
                  style: S.input, type: 'number', min: 1, step: 1000,
                  value: form.timeoutMs,
                  onChange: e => setField('timeoutMs', Number(e.target.value)),
                }),
                h('span', { style: S.hint }, t.timeoutUnit),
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
