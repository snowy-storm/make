# Axhub Make AI 策略模板规则

供 AI Agent 协助用户检查或修改 Axhub Make 的全局 AI 策略模板。不授权修改项目源码、直接处理凭据、安装软件或执行发布。

## 范围

| 类型 | Windows | macOS / Linux |
| --- | --- | --- |
| 策略模板 `ai-strategy-templates.json` | `%USERPROFILE%\.axhub\make\ai-strategy-templates.json` | `~/.axhub/make/ai-strategy-templates.json` |
| 研发环境隔离目录 | `%USERPROFILE%\.axhub-make-dev\.axhub\make\` | `~/.axhub-make-dev/.axhub/make/` |
| 项目级落地 `project-ai.json` | 项目内 `.axhub/make/project-ai.json` | 同左 |

研发环境（`AXHUB_MAKE_HOME_DIR`）与正式环境目录互不影响；操作前先确认当前 Make 管理端口与状态目录。

## 操作原则

1. 先阅读本规则，再读取 `ai-strategy-templates.json`；无法解析时不得覆盖。
2. 写入前列出将修改的模板 `id`、名称和完整字段路径，等待用户确认。
3. 只合并用户明确要求的字段；保留其他模板与未知字段；写回使用两空格缩进并保留末尾换行。
4. 写入后重新解析文件并核对差异；验证失败时恢复原值。
5. 不得猜测模型 ID、服务地址、本地路径或验证结果；不得回显密钥。

## 模板 payload 字段

| 分组 | 用途与约束 |
| --- | --- |
| `automation` | 对话/批注/画布 CLI Agent（`acp:<agent>`）与模型；`defaultIDE`；`injectLocalAiEntry` / `launchLocalAiApp`；`acp.mode` / `acp.timeout`；`agentRunConcurrency`（1–10）；`autoClearCompletedComments`。 |
| `assistant` | 本地 ACP `webBaseUrl` / `apiBaseUrl`；只使用用户提供或本机已验证地址。 |
| `ai.*` | 生图 / 豆包 / 网页任务 / 视觉的公开字段；模板不保存真实密钥，`apiKey` / `accessKey` 保持空字符串。 |
| `toolOpenState` | 本地应用路径：`ide:<agent>.executablePath`、`local-app:<agent>.executablePath`、`cli:<agent>.commandPath`；只合并路径字段，保留同条目其他字段。 |

新建项目选择模板时，Make 会把 payload 写入该项目 `.axhub/make/project-ai.json`，并在读取配置时叠加到全局设置之上。

## API（优先于直接改文件）

当前 Make API 地址由提示词提供。

| 操作 | 方法 |
| --- | --- |
| 列出模板 | `GET <MAKE_API_ORIGIN>/api/ai-strategy-templates` |
| 创建模板 | `POST <MAKE_API_ORIGIN>/api/ai-strategy-templates`（body: `name` / `description` / `payload`） |
| 更新模板 | `PUT <MAKE_API_ORIGIN>/api/ai-strategy-templates/<id>` |
| 删除模板 | `DELETE <MAKE_API_ORIGIN>/api/ai-strategy-templates/<id>` |
| 从当前全局配置生成 payload | `POST ...` 且 `fromCurrentGlobal: true` |

直接编辑 JSON 时，不得写入 `server.secrets.json`，也不得把真实 API Key 写入模板。

## 本地 Agent 验证

与全局设置相同：

1. 先无副作用检测是否已安装，再定位真实路径。
2. 缺失时说明官方渠道，取得确认后才能安装。
3. CLI：写入路径后 `GET <MAKE_API_ORIGIN>/api/agent/versions?agent=<agent>`，`status=installed` 且有版本才保留。
4. ACP Provider：`POST <MAKE_API_ORIGIN>/api/ai/runs?projectId=<PROJECT_ID>`，`scene: "agent-provider-test"`，`client: "acp:<agent>"`，提示词 `请只返回 AXHUB_AGENT_TEST_OK，不要返回其他文字。`
5. 桌面应用：验证可执行路径存在且可启动；无 CLI 版本检测时报告“路径验证通过、CLI 版本检测不适用”。

## 完成报告

- 列出读取/改动的模板、字段路径与复读结果。
- 敏感字段只报告“已保留 / 未设置 / 已清除”，不回显。
- 分别报告 CLI、ACP Provider、桌面打开验证结果。
- 列出因未确认而未执行的安装或凭据操作。
