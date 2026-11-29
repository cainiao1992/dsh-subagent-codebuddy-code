window.__ModuleLoader__.load({
  id: '@cainiao1992/dsh-subagent-codebuddy-code',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    const NS = 'subagent-codebuddy-code'
    const BASE = '/dsh-codebuddy-code'

    /** Bilingual copy; the Host page language picks the row. */
    const COPY = {
      en: {
        title: 'CodeBuddy Code',
        description: 'Configure the CodeBuddy Code subagent: model, authentication, permissions and CLI environment.',
        model: 'Model',
        modelHint: 'Empty uses the CLI default model.',
        reasoning: 'Thinking budget',
        reasoningHint: 'Maps to MAX_THINKING_TOKENS.',
        context: 'Context window',
        contextHint: 'Maps to CODEBUDDY_AUTO_COMPACT_WINDOW.',
        auth: 'Login and authentication',
        authHint: 'Values go to the child process only (CODEBUDDY_API_KEY is the one -p mode always uses).',
        env: 'Environment variables',
        envHint: 'Sends to the CLI process after the harness keeps its own secrets out.',
        permission: 'Permission mode',
        permissionHint: 'How unattended runs treat file and command access.',
        tools: 'Native tool whitelist',
        toolsHint: 'Empty disables every built-in tool.',
        check: 'Environment check',
        checkHint: 'Resolves the CLI exactly as a delegation would.',
        runCheck: 'Run check',
        checking: 'Checking…',
        ready: 'Ready',
        notReady: 'Not ready',
        viaPath: 'Using codebuddy on PATH',
        viaNpx: 'Using npx -y @tencent-ai/codebuddy-code',
        unavailable: 'Neither codebuddy nor npx was found',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        failed: 'Failed',
        addEnv: 'Add variable',
        remove: 'Remove',
        timeout: 'Run timeout (ms)',
        bin: 'Executable',
        binHint: 'A CLI name on PATH, or an absolute path.',
      },
      zh: {
        title: 'CodeBuddy Code',
        description: '配置 CodeBuddy Code 子智能体：模型、登录认证、权限与 CLI 环境。',
        model: '默认模型',
        modelHint: '留空则使用 CLI 默认模型。',
        reasoning: '思考等级',
        reasoningHint: '写入 MAX_THINKING_TOKENS。',
        context: '上下文大小',
        contextHint: '写入 CODEBUDDY_AUTO_COMPACT_WINDOW。',
        auth: '🔐 登录认证',
        authHint: '仅注入子进程（-p 模式始终使用 CODEBUDDY_API_KEY）。',
        env: '环境变量',
        envHint: '在宿主清理自身密钥后注入 CLI 进程。',
        permission: '权限模式',
        permissionHint: '无人值守运行时如何对待文件与命令访问。',
        tools: '原生工具白名单',
        toolsHint: '留空则禁用全部内置工具。',
        check: '环境检查',
        checkHint: '按真实委派的方式解析 CLI。',
        runCheck: '开始检查',
        checking: '检查中…',
        ready: '可用',
        notReady: '不可用',
        viaPath: '使用 PATH 中的 codebuddy',
        viaNpx: '使用 npx -y @tencent-ai/codebuddy-code',
        unavailable: 'codebuddy 与 npx 均未找到',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        failed: '失败',
        addEnv: '添加变量',
        remove: '删除',
        timeout: '运行超时（毫秒）',
        bin: '可执行文件',
        binHint: 'PATH 中的命令名，或绝对路径。',
      },
    }

    const AUTH_ENV = [
      'CODEBUDDY_API_KEY',
      'CODEBUDDY_AUTH_TOKEN',
      'CODEBUDDY_CUSTOM_HEADERS',
      'CODEBUDDY_BASE_URL',
      'CODEBUDDY_INTERNET_ENVIRONMENT',
    ]
    const MODEL_ENV = [
      'MAX_THINKING_TOKENS',
      'CODEBUDDY_AUTO_COMPACT_WINDOW',
      'CODEBUDDY_CODE_MAX_OUTPUT_TOKENS',
    ]

    const styles = {
      root: { display: 'flex', flexDirection: 'column', gap: 18, padding: '4px 0' },
      group: { display: 'flex', flexDirection: 'column', gap: 10 },
      legend: { fontSize: 12, fontWeight: 600, letterSpacing: '0.02em', textTransform: 'uppercase', color: 'var(--dsw-alias-text-secondary)' },
      field: { display: 'flex', flexDirection: 'column', gap: 4 },
      label: { fontSize: 13, color: 'var(--dsw-alias-text-primary)' },
      hint: { fontSize: 12, color: 'var(--dsw-alias-text-secondary)' },
      input: {
        font: 'inherit', fontSize: 13, padding: '6px 8px', borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-default)',
        background: 'var(--dsw-alias-bg-input)', color: 'var(--dsw-alias-text-primary)',
        width: '100%', boxSizing: 'border-box',
      },
      select: {
        font: 'inherit', fontSize: 13, padding: '6px 8px', borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-default)',
        background: 'var(--dsw-alias-bg-input)', color: 'var(--dsw-alias-text-primary)',
      },
      row: { display: 'flex', gap: 8, alignItems: 'flex-end' },
      actions: { display: 'flex', gap: 8, alignItems: 'center' },
      button: {
        font: 'inherit', fontSize: 13, padding: '6px 12px', borderRadius: 6, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-default)',
        background: 'var(--dsw-alias-bg-secondary)', color: 'var(--dsw-alias-text-primary)',
      },
      primary: {
        font: 'inherit', fontSize: 13, padding: '6px 12px', borderRadius: 6, cursor: 'pointer',
        border: '1px solid transparent', background: 'var(--dsw-alias-accent-primary)',
        color: 'var(--dsw-alias-text-on-accent)',
      },
      envRow: { display: 'grid', gridTemplateColumns: 'minmax(140px, 1fr) minmax(160px, 2fr) auto', gap: 8, alignItems: 'center' },
      badge: (ok) => ({
        fontSize: 12, padding: '2px 8px', borderRadius: 999,
        background: ok ? 'var(--dsw-alias-bg-success-subtle)' : 'var(--dsw-alias-bg-danger-subtle)',
        color: ok ? 'var(--dsw-alias-text-success)' : 'var(--dsw-alias-text-danger)',
      }),
      mono: { fontFamily: 'var(--dsw-alias-font-mono)', fontSize: 12, wordBreak: 'break-all' },
    }

    /** Pick the dictionary that matches the page language, falling back to English. */
    function useCopy() {
      return useMemo(() => {
        const lang = (typeof navigator !== 'undefined' && navigator.language || 'en').toLowerCase()
        return lang.startsWith('zh') ? COPY.zh : COPY.en
      }, [])
    }

    async function jsonFetch(path, init) {
      const response = await fetch(`${BASE}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...init,
      })
      const text = await response.text()
      let body
      try { body = text === '' ? undefined : JSON.parse(text) } catch { body = undefined }
      if (!response.ok) throw new Error(body?.error ?? `HTTP ${response.status}`)
      return body
    }

    function Field({ label, hint, children }) {
      return h('div', { style: styles.field },
        h('label', { style: styles.label }, label),
        children,
        hint ? h('div', { style: styles.hint }, hint) : null,
      )
    }

    function SettingsPage() {
      const t = useCopy()
      const [state, setState] = useState(null)
      const [form, setForm] = useState(null)
      const [status, setStatus] = useState({ kind: 'idle' })
      const [probe, setProbe] = useState(null)
      const [probing, setProbing] = useState(false)

      useEffect(() => {
        let cancelled = false
        jsonFetch('/state')
          .then((body) => {
            if (cancelled) return
            setState(body)
            setForm({ ...body.settings })
          })
          .catch((error) => { if (!cancelled) setStatus({ kind: 'error', message: error.message }) })
        return () => { cancelled = true }
      }, [])

      const setEnvKey = useCallback((key, value) => {
        setForm((prev) => {
          const env = { ...prev.env }
          if (value === '') delete env[key]
          else env[key] = value
          return { ...prev, env }
        })
      }, [])

      const [newKey, setNewKey] = useState('')
      const addEnv = useCallback(() => {
        const key = newKey.trim()
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
          setStatus({ kind: 'error', message: 'Invalid environment variable name' })
          return
        }
        setForm((prev) => ({ ...prev, env: { ...prev.env, [key]: prev.env[key] ?? '' } }))
        setNewKey('')
      }, [newKey])

      const runProbe = useCallback(async () => {
        setProbing(true)
        try {
          setProbe(await jsonFetch('/probe', { method: 'POST' }))
          setStatus({ kind: 'idle' })
        } catch (error) {
          setStatus({ kind: 'error', message: error.message })
        } finally {
          setProbing(false)
        }
      }, [])

      const save = useCallback(async () => {
        setStatus({ kind: 'saving' })
        try {
          const body = await jsonFetch('/settings', { method: 'POST', body: JSON.stringify(form) })
          setForm({ ...body.settings })
          setStatus({ kind: 'saved' })
        } catch (error) {
          setStatus({ kind: 'error', message: error.message })
        }
      }, [form])

      if (form === null || state === null) {
        return h('div', { style: styles.root },
          h('div', { style: styles.hint }, status.kind === 'error' ? status.message : t.checking))
      }

      const envKeys = Array.from(new Set([...Object.keys(form.env), ...AUTH_ENV, ...MODEL_ENV])).sort()
      const probeOk = probe?.ready === true

      return h('div', { style: styles.root },
        h('div', null,
          h('div', { style: styles.label, fontWeight: 600, fontSize: 14 }, t.title),
          h('div', { style: styles.hint }, t.description),
        ),

        h('fieldset', { style: { ...styles.group, border: 'none', margin: 0, padding: 0 } },
          h('legend', { style: styles.legend }, t.check),
          h('div', { style: styles.actions },
            h('button', { style: styles.primary, onClick: runProbe, disabled: probing },
              probing ? t.checking : t.runCheck),
            probe === null ? null : h('span', { style: styles.badge(probeOk) }, probeOk ? t.ready : t.notReady),
          ),
          h('div', { style: styles.hint }, t.checkHint),
          probe === null ? null : h('div', { style: styles.field },
            h('div', { style: styles.mono },
              probe.via === 'path' ? t.viaPath : probe.via === 'npx' ? t.viaNpx : t.unavailable),
            probe.effectiveArgv === null ? null
              : h('div', { style: styles.mono }, probe.effectiveArgv.join(' ')),
          ),
        ),

        h('fieldset', { style: { ...styles.group, border: 'none', margin: 0, padding: 0 } },
          h('legend', { style: styles.legend }, t.model),
          h(Field, { label: t.bin, hint: t.binHint },
            h('input', {
              style: styles.input, value: form.bin,
              onChange: (e) => setForm({ ...form, bin: e.target.value }),
            })),
          h(Field, { label: t.model, hint: t.modelHint },
            h('input', {
              style: styles.input, value: form.model,
              onChange: (e) => setForm({ ...form, model: e.target.value }),
            })),
          h(Field, { label: t.reasoning, hint: t.reasoningHint },
            h('input', {
              style: styles.input, value: form.env.MAX_THINKING_TOKENS ?? '',
              onChange: (e) => setEnvKey('MAX_THINKING_TOKENS', e.target.value),
            })),
          h(Field, { label: t.context, hint: t.contextHint },
            h('input', {
              style: styles.input, value: form.env.CODEBUDDY_AUTO_COMPACT_WINDOW ?? '',
              onChange: (e) => setEnvKey('CODEBUDDY_AUTO_COMPACT_WINDOW', e.target.value),
            })),
        ),

        h('fieldset', { style: { ...styles.group, border: 'none', margin: 0, padding: 0 } },
          h('legend', { style: styles.legend }, t.auth),
          h('div', { style: styles.hint }, t.authHint),
          AUTH_ENV.map((key) => h('div', { key, style: styles.envRow },
            h('div', { style: styles.label }, key),
            h('input', {
              style: styles.input,
              type: key.includes('KEY') || key.includes('TOKEN') ? 'password' : 'text',
              placeholder: key === 'CODEBUDDY_INTERNET_ENVIRONMENT' ? 'internal / ioa' : '',
              value: form.env[key] ?? '',
              onChange: (e) => setEnvKey(key, e.target.value),
            }),
            h('div'),
          )),
        ),

        h('fieldset', { style: { ...styles.group, border: 'none', margin: 0, padding: 0 } },
          h('legend', { style: styles.legend }, t.env),
          h('div', { style: styles.hint }, t.envHint),
          envKeys.filter((k) => !AUTH_ENV.includes(k) && !MODEL_ENV.includes(k)).map((key) => h('div', { key, style: styles.envRow },
            h('div', { style: styles.label }, key),
            h('input', {
              style: styles.input, value: form.env[key] ?? '',
              onChange: (e) => setEnvKey(key, e.target.value),
            }),
            h('button', {
              style: styles.button,
              onClick: () => setForm((prev) => {
                const env = { ...prev.env }
                delete env[key]
                return { ...prev, env }
              }),
            }, t.remove),
          )),
          h('div', { style: styles.row },
            h('input', {
              style: styles.input, placeholder: 'CODEBUDDY_…', value: newKey,
              onChange: (e) => setNewKey(e.target.value),
            }),
            h('button', { style: styles.button, onClick: addEnv }, t.addEnv),
          ),
        ),

        h('fieldset', { style: { ...styles.group, border: 'none', margin: 0, padding: 0 } },
          h('legend', { style: styles.legend }, t.permission),
          h(Field, { label: t.permission, hint: t.permissionHint },
            h('select', {
              style: styles.select, value: form.permissionMode,
              onChange: (e) => setForm({ ...form, permissionMode: e.target.value }),
            }, state.permissionModes.map((mode) => h('option', { key: mode, value: mode }, mode)))),
          h(Field, { label: t.tools, hint: t.toolsHint },
            h('input', {
              style: styles.input, value: form.tools,
              onChange: (e) => setForm({ ...form, tools: e.target.value }),
            })),
          h(Field, { label: t.timeout },
            h('input', {
              style: styles.input, type: 'number', value: form.timeoutMs,
              onChange: (e) => setForm({ ...form, timeoutMs: Number(e.target.value) }),
            })),
        ),

        h('div', { style: styles.actions },
          h('button', { style: styles.primary, onClick: save, disabled: status.kind === 'saving' },
            status.kind === 'saving' ? t.saving : t.save),
          status.kind === 'saved' ? h('span', { style: styles.hint }, t.saved) : null,
          status.kind === 'error' ? h('span', { style: styles.badge(false) }, status.message) : null,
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
          label: () => (typeof navigator !== 'undefined' && navigator.language || '').toLowerCase().startsWith('zh')
            ? 'CodeBuddy Code'
            : 'CodeBuddy Code',
          locale: NS,
        }, SettingsPage))
      },
    }
  },
})
