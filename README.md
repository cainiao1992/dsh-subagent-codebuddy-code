# @cainiao1992/dsh-subagent-codebuddy-code

One-shot CodeBuddy Code subagent provider for DeepSeek Harness, modelled on
`@deepseek-ai/dsh-subagent-claude-code`.

## Behavior

The bundle registers two Host rows:

- `subagent-codebuddy-code` — provider `codebuddy-code` on `ctx.subagents`.
- `tool-subagent-codebuddy-code` — global tool `subagent_codebuddy_code` from
  `@deepseek-ai/dsh-tool-subagent`.

A delegation starts a fresh `codebuddy --print --output-format json` process in
the parent session's workspace. The task is sent over stdin; CodeBuddy's built-in
tools are enabled by default (`--tools default`) and its native permission
mode is `acceptEdits`: the child may read and change files, while running
commands still needs approval and is therefore refused in an unattended run.
The child uses the CLI's native login and
settings; no credentials are read or forwarded by this plugin. The session is
not persisted, and only the final answer text is returned to the parent Session.
Reasoning, tool traffic, stderr, usage, and workspace diffs stay out of the
parent log.

Completion requires a JSON `result` frame with `subtype: "success"` (or an
omitted subtype), `is_error: false`, and non-blank `result`. An error subtype,
an invalid result, a non-zero exit, or no result frame settles the run as
`stopReason: "error"` with a bounded diagnostic; raw child output is never
exposed to the model. Cancellation and timeout settle as `aborted`; the managed
process range is terminated on every path once the run settles.

## Requirements

- A CodeBuddy Code CLI: either a `codebuddy` you already have, or the copy that
  ships inside `@tencent-ai/agent-sdk`, which this bundle depends on. Nothing
  extra needs installing — the bundled copy runs on the harness's own Node and
  reuses the ordinary `~/.codebuddy` login.
- Log in once (interactively or with an environment variable) before the first
  delegation; the child reuses whatever credentials the CLI already has.
- If neither CLI can be started, a delegation fails at startup with a
  configuration diagnostic instead of silently trying some other product.

## Settings page

After enabling the bundle, open **Settings → CodeBuddy Code**. The page covers:

- **Environment check** — resolves the CLI exactly as a delegation would
  (PATH first, then npx) and shows the effective argv, so a broken install is
  visible before the first task runs.
- **Model** — default model, thinking budget (`MAX_THINKING_TOKENS`) and
  context window (`CODEBUDDY_AUTO_COMPACT_WINDOW`).
- **🔐 Login and authentication** — `CODEBUDDY_API_KEY`,
  `CODEBUDDY_AUTH_TOKEN`, `CODEBUDDY_CUSTOM_HEADERS`, `CODEBUDDY_BASE_URL`,
  `CODEBUDDY_INTERNET_ENVIRONMENT`. See the
  [IAM environment variables](https://www.codebuddy.cn/docs/cli/iam).
- **Environment variables** — any additional `CODEBUDDY_*` entries.
- **Permission mode**, native tool whitelist and run timeout.

Saving writes to this plugin's row through the harness config editor, so values
survive upgrades and stay in your own profile patch. Secrets entered there are
stored in that patch as plain text; prefer the CLI's own login, or a
`settings.json` indirection, when the profile file is not adequately protected.

## Configuration

Override the provider row in your own profile patch (do not edit this bundle's
`cordis.patch.yml`, which is replaced on upgrade):

```yaml
- insert:
    - id: subagent-codebuddy-code
      name: '@cainiao1992/dsh-subagent-codebuddy-code'
      config:
        bin: codebuddy
        providerName: codebuddy-code
        model: ''            # empty = CLI default
        permissionMode: acceptEdits
        tools: ''            # empty = disable all native tools
        env: {}              # explicit environment overlay
        timeoutMs: 600000
        disposeGraceMs: 3000
```

| Field | Default | Meaning |
|---|---|---|
| `providerName` | `codebuddy-code` | Registry name on `ctx.subagents` |
| `bin` | `codebuddy` | Executable or absolute path to the CLI |
| `model` | CLI default | Optional model id passed as `--model` |
| `permissionMode` | `acceptEdits` | `acceptEdits`, `auto`, `dontAsk`, `plan`, `default`, `bypassPermissions` |
| `tools` | `default` | `--tools` whitelist; `default` enables all, `''` disables all |
| `extraArgs` | `[]` | Extra CLI arguments appended verbatim |
| `env` | `{}` | Explicit environment overlay after subprocess credential scrubbing |
| `timeoutMs` | `600000` | Total budget; exceeding it aborts the run and terminates the CLI |
| `disposeGraceMs` | `3000` | Termination grace for the managed process range |
| `maxStdoutBytes` | `8388608` | Bounded stdout buffer |
| `maxStderrBytes` | `16384` | Bounded stderr buffer |

The child can use its native tools outside the DSH file sandbox and without
per-item approval. What it may actually do is bounded by `permissionMode`:
`acceptEdits` (the default) allows file changes but refuses commands,
`bypassPermissions` allows both. Use permissive combinations only for trusted
tasks. Do not set `CODEBUDDY_IS_SANDBOX=1`; it skips high-risk confirmations and
is intended only for isolated sandboxes.
