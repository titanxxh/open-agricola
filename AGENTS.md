# AGENTS

Open Agricola 是后端权威、通过 WebSocket 实时同步的 Agricola 在线桌游。`shared/` 是规则、引擎、卡牌和协议，`server/` 是房间与 `GameState` 的唯一写入者 `GameSession`，`client/` 只做展示和输入。

## 命令

- 本地应用只用 `./restart-local.sh` 启动或重启。
- 定向测试用 `pnpm verify focus <file.test.ts>`，浏览器验收用 `pnpm verify <file.spec.ts>`。
- 交付前运行 `pnpm run check:architecture`：lint、分层、卡牌边界和生成文件同步都在其中。

## 门禁查不到的规则

- 卡牌能力写在卡牌文件里，复用现有 hook、modifier 和标准 leaf（`gain`、`pay`、`exchange`、`breed` 等）。只有服务多张卡的通用机制才改 effects、engine、session 或 `GameSession`。
- 卡面的 “may / can / up to” 让玩家选择；只有真正需要决定时才提示。
- 卡牌改动配两人 Session 测试（`server/__tests__/_helpers/session-fixtures.ts`），至少一个生效场景、一个不应触发的场景。支付、选择、延迟效果和跨玩家流程必须用 Session 测试。
- 项目已上线：改 `engineStack`、pending cursor、action id 或命令格式时，旧存档恢复后必须能继续操作。
- WebSocket 是唯一的规则写入链路，HTTP 不新增写规则的路径。

<important if="评审 PR、diff 或他人的改动">

## Code Review Rules

本节标题固定为英文：Codex 的 GitHub 评审按这个标题查找评审规则。

### 卡牌改动

- 逐张、逐条按 `docs/CARD_AUTHORING.md` 开头的 Card contract 评审改动的卡。违反任何一条按 P1 上报，写明规则名和一个具体的 Session 场景：准备、命令、错误结果。
- 玩家已接受的选择让后面的必选步骤付不起，随后进入 `engine-blocked` 并等待 `undoStep` / `undoAction`，这是 Card contract 的 Admission 规则下的设计结果（ADR 0015、`D014_HammerCrusher`）。卡漏查自己的前提、目标或费用而进入 `engine-blocked` 时才上报。
- `shared/cards/helpers/` 下不改核心路径的新文件属于卡牌改动。为单张卡改核心路径，按 Closure 规则上报。

</important>
