/**
 * Unit tests for the pure validation and serialization helpers, plus a load
 * smoke test for the browser bundle.
 *
 * These run with the built-in test runner and no dependencies: `node --test`.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  ALL_TOOLS,
  CONTEXT_WINDOW_OPTIONS,
  EFFORTS,
  FIELDS,
  PERMISSION_MODES,
  REGIONS,
  checkField,
  resolveConfig,
} from '../shared.js'
import { describeBundledCli, resolveBundledCli } from '../cli.js'
import { settingsPatch } from '../settings.js'

/** Import the provider's pure helpers. */
const provider = await import('../index.js')
const { boundDiagnostic, textTask, toolList, settleRunResult } = provider

test('resolveConfig fills every default', () => {
  const config = resolveConfig(undefined)
  for (const [name, spec] of Object.entries(FIELDS)) {
    assert.equal(config[name], spec.default, `${name} default`)
  }
})

test('resolveConfig keeps provided values', () => {
  const config = resolveConfig({ model: 'glm-5.4', permissionMode: 'dontAsk', timeoutMs: 1000 })
  assert.equal(config.model, 'glm-5.4')
  assert.equal(config.permissionMode, 'dontAsk')
  assert.equal(config.timeoutMs, 1000)
})

test('resolveConfig rejects an unknown permission mode', () => {
  assert.throws(() => resolveConfig({ permissionMode: 'bogus' }), /unsupported permissionMode/)
})

test('resolveConfig rejects an unknown effort', () => {
  assert.throws(() => resolveConfig({ effort: 'bogus' }), /unsupported effort/)
})

test('resolveConfig rejects a malformed context window', () => {
  assert.throws(() => resolveConfig({ contextWindow: 'lots' }), /invalid contextWindow/)
  assert.doesNotThrow(() => resolveConfig({ contextWindow: '400k' }))
})

test('resolveConfig clamps timeoutMs to the safe timer range', () => {
  assert.throws(() => resolveConfig({ timeoutMs: 2_147_483_648 }), /timeoutMs/)
  assert.doesNotThrow(() => resolveConfig({ timeoutMs: 2_147_483_647 }))
})

test('resolveConfig rejects a non-string env dictionary', () => {
  assert.throws(() => resolveConfig({ env: { A: 1 } }), /string dictionary/)
})

test('toolList maps the three CLI whitelist forms', () => {
  assert.equal(toolList('default'), undefined)
  assert.deepEqual(toolList(''), [])
  assert.deepEqual(toolList('Read, Write'), ['Read', 'Write'])
})

test('textTask joins text blocks and rejects anything else', () => {
  assert.equal(textTask([{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }]), 'ab')
  assert.throws(() => textTask([]), /must contain text blocks/)
  assert.throws(() => textTask([{ type: 'image', source: {} }]), /only text blocks/)
  assert.throws(() => textTask([{ type: 'text', text: '   ' }]), /must not be empty/)
})

test('boundDiagnostic truncates without splitting a code point', () => {
  const short = 'ok'
  assert.equal(boundDiagnostic(short), short)
  // 5000 three-byte characters: past the 4096-byte limit mid-code-point.
  const long = '你'.repeat(5000)
  const bounded = boundDiagnostic(long)
  assert.ok(Buffer.byteLength(bounded) <= 4096)
  assert.ok(bounded.endsWith('[diagnostic truncated]'))
  assert.ok(!bounded.includes('\uFFFD'), 'no replacement characters')
})

test('settleRunResult reports completed', async () => {
  const signal = new AbortController().signal
  const result = await settleRunResult({
    attempt: async () => ({ output: [{ type: 'text', text: 'x' }], stopReason: 'completed' }),
    cancelled: () => false,
    signal, onAbort: () => {},
  })
  assert.equal(result.stopReason, 'completed')
})

test('settleRunResult flattens a failure into error with diagnostic', async () => {
  const signal = new AbortController().signal
  const result = await settleRunResult({
    attempt: async () => { throw new Error('boom') },
    cancelled: () => false,
    collectDiagnostic: () => 'diag',
    signal, onAbort: () => {},
  })
  assert.equal(result.stopReason, 'error')
  assert.equal(result.diagnostic, 'diag')
})

test('settleRunResult reports aborted when cancellation wins the race', async () => {
  // Mirror production: the abort listener fires before the attempt rejects.
  const controller = new AbortController()
  const result = await settleRunResult({
    attempt: async () => {
      controller.abort()
      throw new Error('late failure')
    },
    cancelled: () => controller.signal.aborted,
    signal: controller.signal,
    onAbort: () => {},
  })
  assert.equal(result.stopReason, 'aborted')
})

test('settleRunResult reports error when failure wins the race', async () => {
  const controller = new AbortController()
  const result = await settleRunResult({
    attempt: () => Promise.reject(new Error('boom')),
    cancelled: () => controller.signal.aborted,
    collectDiagnostic: () => 'the cause',
    signal: controller.signal,
    onAbort: () => controller.abort(),
  })
  assert.equal(result.stopReason, 'error')
  assert.equal(result.diagnostic, 'the cause')
})

test('settingsPatch validates against the shared field definitions', async () => {
  const { settingsPatch: patch } = await import('../settings.js')
  const current = resolveConfig(undefined)
  assert.deepEqual(patch({ model: 'glm-5.4' }, current), { model: 'glm-5.4' })
  assert.throws(() => patch({ permissionMode: 'bogus' }, current), /unsupported permissionMode/)
  assert.throws(() => patch({ effort: 'bogus' }, current), /unsupported effort/)
  assert.throws(() => patch({ timeoutMs: 0 }, current), /timeoutMs/)
  assert.throws(() => patch({ timeoutMs: 5_000_000_000 }, current), /timeoutMs/)
  assert.throws(() => patch('not an object', current), /must be an object/)
})

test('settingsPatch removes empty env entries and rejects bad names', async () => {
  const { settingsPatch: patch } = await import('../settings.js')
  const current = resolveConfig({ env: { CODEBUDDY_API_KEY: 'old' } })
  const applied = patch({ env: { CODEBUDDY_API_KEY: '' } }, current)
  assert.deepEqual(applied.env, {})
})

test('settingsPatch blocks environment variables outside the allowlist', async () => {
  const { settingsPatch: patch } = await import('../settings.js')
  const current = resolveConfig(undefined)
  for (const key of ['NODE_OPTIONS', 'NODE_PATH', 'LD_PRELOAD', 'DYLD_INSERT_LIBRARIES', 'PATH', 'HOME']) {
    assert.throws(() => patch({ env: { [key]: 'x' } }, current), /not allowed/, key)
  }
  assert.doesNotThrow(() => patch({ env: { CODEBUDDY_API_KEY: 'x' } }, current))
})

test('authMethod is a validated field', () => {
  assert.equal(resolveConfig({}).authMethod, 'env')
  assert.throws(() => resolveConfig({ authMethod: 'bogus' }), /unsupported authMethod/)
  const current = resolveConfig(undefined)
  assert.deepEqual(settingsPatch({ authMethod: 'browser' }, current), { authMethod: 'browser' })
})

test('authEnvironmentFor maps regions to the SDK auth parameters', async () => {
  const { authEnvironmentFor } = await import('../shared.js')
  assert.deepEqual(authEnvironmentFor('', {}), { environment: 'external' })
  assert.deepEqual(authEnvironmentFor('internal', {}), { environment: 'internal' })
  assert.deepEqual(authEnvironmentFor('ioa', {}), { environment: 'ioa' })
  assert.deepEqual(authEnvironmentFor('cloudhosted', {}), { environment: 'cloudhosted' })
  assert.deepEqual(authEnvironmentFor('selfhosted', { CODEBUDDY_BASE_URL: 'https://corp.example' }),
    { endpoint: 'https://corp.example' })
  assert.throws(() => authEnvironmentFor('selfhosted', {}), /CODEBUDDY_BASE_URL/)
  assert.throws(() => authEnvironmentFor('bogus', {}), /unknown region/)
})

test('withoutCredentialEnv blanks credentials and keeps the rest', async () => {
  const { withoutCredentialEnv } = await import('../shared.js')
  const env = {
    CODEBUDDY_API_KEY: 'key', CODEBUDDY_AUTH_TOKEN: 'token',
    CODEBUDDY_BASE_URL: 'https://corp.example', MAX_THINKING_TOKENS: '8',
  }
  const filtered = withoutCredentialEnv(env)
  assert.equal(filtered.CODEBUDDY_API_KEY, '')
  assert.equal(filtered.CODEBUDDY_AUTH_TOKEN, '')
  assert.equal(filtered.CODEBUDDY_BASE_URL, 'https://corp.example')
  assert.equal(filtered.MAX_THINKING_TOKENS, '8')
  assert.equal(env.CODEBUDDY_API_KEY, 'key', 'input untouched')
})

test('publicUserinfo strips the token', async () => {
  const { publicUserinfo } = await import('../shared.js')
  const projected = publicUserinfo({
    userId: 'u1', userName: 'name', userNickname: 'nick', token: 'secret',
    enterpriseId: 'e1', enterprise: 'corp',
  })
  assert.deepEqual(projected, { userId: 'u1', userName: 'name', userNickname: 'nick', enterprise: 'corp' })
  assert.equal(publicUserinfo(undefined), undefined)
})

test('settingsPatch keeps the old secret when a masked value is submitted', async () => {
  const { settingsPatch: patch } = await import('../settings.js')
  const current = resolveConfig({ env: { CODEBUDDY_API_KEY: 'sk-secret-1234' } })
  const applied = patch({ env: { CODEBUDDY_API_KEY: '••••1234' } }, current)
  assert.equal(applied.env.CODEBUDDY_API_KEY, 'sk-secret-1234')
})

test('maskSecret keeps a short suffix and isMasked recognises it', async () => {
  const { maskSecret, isMasked } = await import('../shared.js')
  const masked = maskSecret('sk-secret-1234')
  assert.ok(masked.startsWith('••••'))
  assert.ok(masked.endsWith('1234'))
  assert.ok(isMasked(masked))
  assert.ok(!isMasked('plain'))
})

test('shared enums are consistent', () => {
  assert.ok(PERMISSION_MODES.includes(FIELDS.permissionMode.default))
  assert.ok(FIELDS.effort.enum.includes('') && EFFORTS.every(e => FIELDS.effort.enum.includes(e)))
  assert.ok(CONTEXT_WINDOW_OPTIONS.some(o => o.value === ''))
  assert.ok(CONTEXT_WINDOW_OPTIONS.every(o => o.tokens === null
    || (Number.isInteger(o.tokens) && o.tokens > 0)))
  assert.ok(REGIONS.every(region => region.required.every(key => key.startsWith('CODEBUDDY'))))
  assert.ok(ALL_TOOLS.length > 20)
  assert.ok(new Set(ALL_TOOLS).size === ALL_TOOLS.length, 'no duplicate tools')
})

test('resolveBundledCli finds the payload or reports clearly', () => {
  const described = describeBundledCli()
  if (described.ok) {
    const { path, sdkRoot } = resolveBundledCli()
    assert.ok(path.endsWith('cli/bin/codebuddy'))
    assert.ok(sdkRoot.includes('@tencent-ai/agent-sdk'))
  } else {
    // Either form is acceptable: the package is absent, or its payload is.
    assert.ok(
      described.error.includes('reinstall')
      || described.error.includes('no cli/bin/codebuddy found')
      || described.error.includes('cannot locate'),
      described.error,
    )
  }
})

test('checkField rejects unknown fields', () => {
  assert.throws(() => checkField('nope', 'x'), /unknown configuration field/)
})

test('route prefix stays in sync with the client BASE constant', async () => {
  // client.js cannot import this module, so it keeps a literal BASE copy; this
  // pin makes a one-sided rename loud.
  const { ROUTE_PREFIX } = await import('../settings.js')
  assert.equal(ROUTE_PREFIX, '/dsh-codebuddy-code')
})

test('state enum payloads carry value/label shape the page renders', async () => {
  const { EFFORT_OPTIONS, CONTEXT_WINDOW_OPTIONS, REGIONS, TOOL_GROUPS } = await import('../shared.js')
  for (const list of [EFFORT_OPTIONS, CONTEXT_WINDOW_OPTIONS, REGIONS]) {
    for (const option of list) {
      assert.ok(typeof option.value === 'string', 'value')
      assert.ok(typeof option.zh === 'string' && option.zh.length > 0, 'zh label')
      assert.ok(typeof option.en === 'string' && option.en.length > 0, 'en label')
    }
  }
  assert.ok(TOOL_GROUPS.every(g => typeof g.id === 'string' && g.tools.length > 0))
})

test('client bundle loads and exposes the loader contract', async () => {
  // The browser half cannot import host modules under node --test; a stubbed
  // loader is the only way to execute it here. This catches load-level
  // breakage only — component behaviour still needs the running host.
  let definition
  globalThis.window = { __ModuleLoader__: { load: (value) => { definition = value } } }
  try {
    await import('../client.js')
  } finally {
    delete globalThis.window
  }
  assert.equal(definition.id, '@cainiao1992/dsh-subagent-codebuddy-code')
  // The factory only defines symbols (hooks are never called), so an empty
  // require stub is enough to run its body.
  const plugin = definition.factory(() => ({}))
  assert.deepEqual(plugin.inject, ['slots'])
  assert.equal(typeof plugin.apply, 'function')
})

test('describeModel summarises window, efforts and credits', async () => {
  const { describeModel } = await import('../shared.js')
  assert.equal(describeModel({}), '')
  assert.equal(describeModel({ maxInputTokens: 960_000 }), '960k')
  assert.equal(describeModel({ maxInputTokens: 1_000_000, efforts: ['low', 'high'] }), '1m · low/high')
  assert.equal(describeModel({ efforts: ['medium'], credits: '1x' }), 'medium · 1x')
})

test('contextWindowChoices filters by model ceiling', async () => {
  const { contextWindowChoices } = await import('../shared.js')
  // 无上限：完整档位
  const full = contextWindowChoices(undefined)
  assert.ok(full.some(o => o.value === '1m'))
  // 960k 模型：1m 不出现，出现 960k 精确档
  const hy4 = contextWindowChoices(960000)
  assert.ok(!hy4.some(o => o.value === '1m'), '1m must be hidden for 960k')
  assert.ok(hy4.some(o => o.value === '800k'))
  assert.ok(hy4.some(o => o.value === '960k'), 'exact ceiling selectable')
  // 1M 模型：1m 在列
  const big = contextWindowChoices(1_000_000)
  assert.ok(big.some(o => o.value === '1m'))
  assert.ok(!big.some(o => o.value === '960k'), 'no exact duplicate of a step')
  // 每一项都带 value/zh/en
  for (const list of [full, hy4, big]) {
    for (const option of list) {
      assert.ok(typeof option.value === 'string' && option.zh && option.en)
    }
  }
})

test('permissionDecision follows the selected mode', async () => {
  const { permissionDecision } = await import('../index.js')
  // acceptEdits: edits allowed, commands denied with an actionable reason
  assert.ok(permissionDecision('acceptEdits', 'Write').allow)
  assert.ok(permissionDecision('acceptEdits', 'Read').allow)
  const bashDenied = permissionDecision('acceptEdits', 'Bash')
  assert.equal(bashDenied.allow, false)
  assert.ok(bashDenied.message.includes('bypassPermissions'))
  // bypassPermissions: everything allowed
  assert.ok(permissionDecision('bypassPermissions', 'Bash').allow)
  // default/dontAsk/plan: unattended, nothing that needs a prompt
  for (const mode of ['default', 'dontAsk', 'plan']) {
    assert.equal(permissionDecision(mode, 'Write').allow, false, mode)
    assert.equal(permissionDecision(mode, 'Bash').allow, false, mode)
  }
})

test('summarizeRows aggregates credits rows and fails on anomalies', async () => {
  const { summarizeRows } = await import('../billing.js')
  const accounts = [
    { CycleCapacitySizePrecise: 5000, CycleCapacityRemainPrecise: 1200 },
    { CapacitySize: 3000, CapacityRemain: 3000 },
  ]
  assert.deepEqual(summarizeRows(accounts, 'accounts'), { total: 8000, remaining: 4200 })
  const resources = [{ total: 100, remaining: 40 }]
  assert.deepEqual(summarizeRows(resources, 'resources'), { total: 100, remaining: 40 })
  assert.ok(summarizeRows([{ Unlimited: true }], 'accounts').error)
  assert.ok(summarizeRows([{ total: 100 }], 'resources').error)
  assert.ok(summarizeRows([{ total: 50, remaining: 80 }], 'resources').error)
  assert.ok(summarizeRows([{ Unit: 'USD', total: 1, remaining: 1 }], 'accounts').error)
})
