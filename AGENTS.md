# dsh-subagent-codebuddy-code

DeepSeek Harness(DSH)组合包:一次性 CodeBuddy Code 子代理 provider。每次委派在父会话工作区里跑官方 Agent SDK 的 `query()`,只把最终答案返回父 Session。`cordis.patch.yml` 注册两行:provider(`ctx.subagents`)+ 全局委派工具(`@deepseek-ai/dsh-tool-subagent`)。形态参照 `@deepseek-ai/dsh-subagent-claude-code`。

## 命令

- `npm test` — `node --test`,零外部依赖;`@tencent-ai/agent-sdk`(约 227MB 硬依赖)未安装时测试也必须通过
- `node --check <file.js>` — 语法检查;**没有** build / lint / typecheck,纯 JS ESM
- client.js 的唯一自动化防线是加载冒烟测试(stub `window.__ModuleLoader__`);组件行为只能靠运行中的宿主手测

## 模块边界

| 文件 | 职责 |
|---|---|
| `index.js` | provider 注册 + 单次委派生命周期(`apply` / `settleRunResult` / `consume`) |
| `shared.js` | **唯一事实源**:FIELDS 配置定义 + 两半共用的枚举与纯函数(零依赖) |
| `cli.js` | 解析 SDK 捆绑的 CLI payload(三路 anchor,导出 `SDK_PACKAGE`) |
| `settings.js` | HTTP 路由 + SDK 编排(模型目录、浏览器登录);校验归 shared.js |
| `client.js` | 浏览器半边设置页(DSH Client loader 单文件工厂) |
| `test/core.test.js` | 纯函数测试 + client 加载冒烟 |

## 架构规则(违反即为缺陷)

- **Host 算、浏览器渲染**:派生数据(窗口阶梯、模型 blurb、effort/窗口选项)由 `/state` 和 `/models` 投影;client.js 只拥有文案(COPY)。不要在 client.js 重新实现 Host 侧逻辑
- **client.js loader 限制**:`require` 只能到宿主模块(react/locale),必须保持单文件;与 Host 的被迫镜像(如 `toolList` ↔ `readTools`/`writeTools`)在注释中标注,不要"修复"成共享导入
- **所有注册走 `ctx`**(`ctx.inject` / `ctx.effect` / `ctx.subagents`),卸载自动清理;`configEditor` 经 `ctx.get` 探测是**有意的可选依赖**(persist 处注释说明),不要改成 `inject`
- **配置以 `shared.js` FIELDS 为准**:`resolveConfig` 校验失败 → fiber FAILED(响亮);设置页写入经 configEditor,`EDITABLE_KEYS` 把门
- **路由守卫**:loopback-only + JSON content-type;`ROUTE_PREFIX` 必须与 client 的 `BASE` 一致(有测试钉住,改名两边同步)
- **env 白名单**:`ALLOWED_ENV_KEYS` 之外拒写;`authMethod: 'browser'` 时凭据键(`CREDENTIAL_ENV_KEYS`)由 `withoutCredentialEnv` 置空串——同时屏蔽 config 存量与 Host 进程继承值
- **userinfo 的 token 永不出 Host**(`publicUserinfo` 投影);认证区域映射用 `authEnvironmentFor`(selfhosted 必须有 `CODEBUDDY_BASE_URL`,未知 region 响亮报错)
- **契约**:超时结算为 `aborted`(README 文档化),timer 回调里 `logFailure` 保证可观测;错误信息带定位上下文

## 已知坑

- SDK 用 `unstable_v2_*` API(`createSession` / `authenticate` / `logout`)——`^0.3.307` 只放行 patch 更新,升级后先跑测试;两个 API 的 `pathToCodeBuddyCode` 拼写不同(session 大写 B,authenticate 小写 b)
- **SDK 一律经 `cli.js` 的 `loadSdkModule()` 导入**(按绝对 entry 路径)。不要写裸包名 `import('@tencent-ai/agent-sdk')`:ESM loader 会缓存解析失败——install 布局切换(link↔git clone)后,包明明在别处也会永远报 Cannot find package;绝对路径 specifier 不受缓存影响
- `engines.dsh: ^0.2.3-alpha.2` 是 DSH 基线;patch 语义是**整行替换 config**,覆盖他层行要重述全部键
- `cordis.patch.yml` 是 bundle 自带层,升级会被替换;用户自定义应写进自己 profile 的 patch
- 浏览器登录状态是 Host 内存态(单流,`POST /login` 幂等兼作状态查询);账户信息用 `readAccount`(settings.js)——`createSession` + `transport.sendControlRequest({subtype:'initialize'})` 握手即可,零模型调用零额度;不要改回 `query()` 探针(会消耗额度,且限流期间完全不可用)

## 改动前读

- `README.md` — 行为契约、配置表、安全边界
- 各文件头注释 — 模块地图与设计动机(「为什么」都写在那里)
- DSH 插件铁律与契约以用户级 skill `dsh-plugin-dev-skill` 的 References 为准(打包/配置层/事件)
- 提交:Conventional Commits + 解释动机的 body;公开协作(PR/issue)用英文
