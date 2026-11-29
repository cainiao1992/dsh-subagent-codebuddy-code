# @cainiao1992/dsh-subagent-codebuddy-code

One-shot CodeBuddy Code subagent provider for DeepSeek Harness, modelled on
`@deepseek-ai/dsh-subagent-claude-code`.

## Behavior

The bundle registers two Host rows:

- `subagent-codebuddy-code` — provider `codebuddy-code` on `ctx.subagents`.
- `tool-subagent-codebuddy-code` — global tool `subagent_codebuddy_code` from
  `@deepseek-ai/dsh-tool-subagent`.

A delegation runs the official Agent SDK's `query()` against the CLI payload
bundled with `@tencent-ai/agent-sdk`, so a fresh install needs no separate
CodeBuddy setup: the payload reuses the ordinary `~/.codebuddy` login. If a
`codebuddy` already exists on `PATH`, that one is used instead and the bundled
payload stays untouched. Only the final answer text is returned to the parent
Session — reasoning, tool traffic, stderr, usage and workspace diffs stay out
of the parent log.

Completion requires a `result:success` message with a non-blank `result`.
Every other outcome settles the run as `stopReason: "error"` with a bounded
diagnostic. Raw child output never reaches the model. Cancellation and timeout
settle as `aborted`; the run's stream is closed explicitly so the SDK reaps the
CLI process before the host reports disposal.

## Requirements

- The CodeBuddy CLI payload ships inside `@tencent-ai/agent-sdk` (a hard
  dependency, about 227 MB installed). No separate CodeBuddy install needed.
- Log in once before the first delegation — either interactively with a
  browser (the settings page drives the SDK's authenticate flow) or with an
  environment variable; the child reuses whatever credentials the CLI
  already has.
- If neither the payload nor a usable CLI can be started, a delegation fails at
  startup with a configuration diagnostic instead of trying some other product.

## Settings page

After enabling the bundle, open **Settings → CodeBuddy Code**:

- **Model** — the dropdown reads the catalogue the CLI itself publishes
  (context window, reasoning effort levels, credit multiplier), with a reload
  button. Thinking effort follows the selected model's supported levels.
- **🔐 Login and authentication** — service region plus a login method;
  the two methods are mutually exclusive and exactly one is active:
  - **Environment variables** — `CODEBUDDY_API_KEY`,
    `CODEBUDDY_AUTH_TOKEN`, `CODEBUDDY_CUSTOM_HEADERS` and
    `CODEBUDDY_BASE_URL` as each region requires. Secret values are masked in
    the page and never echoed back after saving; submit an empty value to clear.
  - **Browser login** — runs the SDK's `unstable_v2_authenticate` flow: the
    Host opens the login page in your browser (desktop profiles) and the page
    shows the link as a fallback. The button doubles as a status check — when
    the CLI already holds a valid keyring token it answers immediately with
    the account name. "Log out" clears the cached token. Stored environment
    credentials are kept but not passed to the child while this method is
    selected.
- **Environment variables** — a closed allowlist of `CODEBUDDY_*` and
  `MAX_THINKING_TOKENS`-style entries. Names outside the list are rejected.
- **Permission mode, native tool whitelist, run timeout.**

Saving writes to this plugin's row through the harness config editor, so the
values survive upgrades and stay in your own profile patch. Secret values are
stored there as plain text; prefer the CLI's own login, or a `settings.json`
indirection, when the profile file is not adequately protected.

## Configuration

Override the provider row in your own profile patch (do not edit this bundle's
`cordis.patch.yml`, which is replaced on upgrade):

```yaml
- insert:
    - id: subagent-codebuddy-code
      name: '@cainiao1992/dsh-subagent-codebuddy-code'
      config:
        providerName: codebuddy-code
        authMethod: env      # env = credential variables; browser = CLI keyring token
        model: ''            # empty = CLI default
        permissionMode: acceptEdits
        tools: default       # default = all built-in tools; '' = none
        effort: ''           # empty = model default; minimal..max
        contextWindow: ''    # empty = model window; auto, 200k..1m
        timeoutMs: 600000
        env: {}              # allowlisted environment overlay
```

| Field | Default | Meaning |
|---|---|---|
| `providerName` | `codebuddy-code` | Registry name on `ctx.subagents` |
| `authMethod` | `env` | `env` passes the credential variables to the child; `browser` blanks them and relies on the token cached by a browser login (the SDK's authenticate flow above) |
| `model` | CLI default | Optional model id |
| `permissionMode` | `acceptEdits` | File edits run without a prompt; commands are refused. `bypassPermissions` allows both. |
| `tools` | `default` | `default` enables all built-in tools, `''` disables all |
| `effort` | model default | `minimal` … `max` |
| `contextWindow` | model window | `auto` or `200k` … `1m` |
| `modelEnv` | — | Sets `CODEBUDDY_MODEL` for the child |
| `timeoutMs` | `600000` | Whole-run budget; exceeding it aborts and closes the stream |
| `env` | `{}` | Allowlisted environment overlay |

The child's tools run outside the DSH file sandbox and without per-item
approval. What it may actually do is bounded by `permissionMode`:
`acceptEdits` (the default) allows file changes but refuses commands,
`bypassPermissions` allows both. Use permissive combinations only for trusted
tasks. Do not set `CODEBUDDY_IS_SANDBOX=1`; it skips high-risk confirmations
and is intended only for isolated sandboxes.

## Development

```sh
npm install
npm test          # node --test, no extra dependencies
```

The module layout follows responsibility boundaries: `shared.js` owns the
configuration field definitions and the enums both halves consume; `cli.js`
resolves the bundled CLI payload; `settings.js` is only HTTP routing; `index.js`
registers the provider and owns a run's lifecycle.
