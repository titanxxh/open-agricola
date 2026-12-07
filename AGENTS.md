# AGENTS

> 适用 Claude Code / Cursor / Codex 等 agent；`CLAUDE.md` 软链到本文件。

Open Agricola 是后端权威、通过 WebSocket 实时同步的 Agricola 在线桌游。`shared/` 是规则、引擎、卡牌和协议，`server/` 是房间与 `GameState` 的唯一写入者 `GameSession`，`client/` 只做展示和输入。

## 命令与环境

- 统一使用 Node.js 24.15+（`^24.15.0 || >=26.0.0`，不支持 Node 25）；`pnpm install` 需 `canvas` 系统库（`libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libpixman-1-dev`）。
- 本地应用只用 `./restart-local.sh`（局域网用 `--intranet`）启动或重启。
- 定向测试用 `pnpm verify focus <file.test.ts>`，浏览器验收用 `pnpm verify <file.spec.ts>`。
- 交付前运行 `pnpm run check:architecture`：lint、分层、卡牌边界和生成文件同步都在其中。

## 门禁查不到的规则

- 卡牌能力写在卡牌文件里，复用现有 hook、modifier 和标准 leaf（`gain`、`pay`、`exchange`、`breed` 等）。只有服务多张卡的通用机制才改 effects、engine、session 或 `GameSession`。
- 卡面的 “may / can / up to” 让玩家选择；只有真正需要决定时才提示。
- 卡牌改动配两人 Session 测试（`server/__tests__/_helpers/session-fixtures.ts`），至少一个生效场景、一个不应触发的场景。支付、选择、延迟效果和跨玩家流程必须用 Session 测试。
- 项目已上线：改 `engineStack`、pending cursor、action id 或命令格式时，旧存档恢复后必须能继续操作，遵循 [保留对局的升级兼容性](docs/HOW_TO_DEPLOY.md#compatibility-of-retained-games)。
- WebSocket 是唯一的规则写入链路，HTTP 不新增写规则的路径。

<important if="准备 commit、rebase、push、查 CI 或合入 PR">

## Git 与 CI

- 永远使用 rebase，禁止 merge；push 前先 rebase `main` 并按实际变化重新取得验证证据。
- push 后必须等当前 head 的 GitHub Actions 检查结束，失败立即定位修复。检查范围、查 run/日志和重跑命令见 `docs/operations/ci-checks.md`。
- `.env` 已有 `GH_TOKEN`，source 后可调 GitHub API。
- 除非用户明确要求，绝不提交 `docs/superpowers/*` 中的 spec、plan 或 working notes（即使 skill 默认提交）；每次 `git add` 显式排除。

</important>

<important if="发布版本、部署服务、核对发布证据或修改部署配置">

## 发版与运维

- 发布、部署和备份由 owner 在本机用私有仓 `titanxxh/open-agricola-ops` 执行，见该仓 `AGENTS.md` 与 `docs/HOW_TO_DEPLOY.md` 的 [Owner operations](docs/HOW_TO_DEPLOY.md#owner-operations)；本仓不再包含这些运维工具代码。
- 发布证据的唯一契约见 [Release evidence contract](docs/HOW_TO_DEPLOY.md#release-evidence-contract)（默认完整 owner-local 回执，ADR 0046；原生 GitHub 回执为备用）：本机定向检查或发布演练不能冒充完整候选证明，本机命令也不能冒充 GitHub jobs。
- GitHub Actions 固定使用 `ubuntu-latest`，额度不足直接失败，不使用 self-hosted runner。

</important>

<important if="新增或修改界面译文、语言键或 i18n.ref">

## 译文（i18n）

- 译文源在独立仓库 `titanxxh/open-agricola-i18n`（本机 `/home/xxh/agricola-i18n`）。先读该仓文档并核对远端 `main` 与本仓 `i18n.ref`，用独立 worktree 修改 `locales/en.json`、`locales/zh.json` 并构建测试 packs，合并后再更新本仓 `i18n.ref` 并跑 `build:i18n`、`lint:i18n`。发布顺序为先发语言源、再发消费该 pin 的应用。

</important>

<important if="创建、读取或更新 GitHub Issue、PRD 或分诊标签">

## Issue tracker

- Issues 与 PRDs 用 `gh` 管理在 `titanxxh/open-agricola`，见 `docs/agents/issue-tracker.md`；五角色分诊标签（`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`）见 `docs/agents/triage-labels.md`。

</important>

<important if="评审 PR、diff 或他人的改动">

## Code Review Rules

本节标题固定为英文：Codex 的 GitHub 评审按这个标题查找评审规则。

### 卡牌改动

- 逐张、逐条按 `docs/CARD_AUTHORING.md` 开头的 Card contract 评审改动的卡。违反任何一条按 P1 上报，写明规则名和一个具体的 Session 场景：准备、命令、错误结果。
- 玩家已接受的选择让后面的必选步骤付不起，随后进入 `engine-blocked` 并等待 `undoStep` / `undoAction`，这是 Card contract 的 Admission 规则下的设计结果（ADR 0015、`D014_HammerCrusher`）。卡漏查自己的前提、目标或费用而进入 `engine-blocked` 时才上报。
- `shared/cards/helpers/` 下不改核心路径的新文件属于卡牌改动。为单张卡改核心路径，按 Closure 规则上报。

</important>

## Docs map

| Topic | Doc |
|---|---|
| Architecture & Domain | `CONTEXT.md`、`docs/ARCHITECTURE.md` → `docs/architecture/*.md` |
| Deployment & Release | `docs/HOW_TO_DEPLOY.md` |
| CI checks & GitHub API | `docs/operations/ci-checks.md` |
| Platform & Workshop | `docs/PLATFORM_DESIGN.md`、`docs/test/llm-card-gen.md` |
| Card authoring & tests | `docs/CARD_AUTHORING.md`、`docs/CARD_TEST_TEMPLATE.md`、`docs/card_implementation_status.md` |
| GitHub OAuth setup | `docs/operations/github-oauth-app-setup.md` |
