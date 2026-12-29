[![Open Agricola — 一起玩，创造你的农场世界](docs/assets/social-preview.png)](https://open-agricola.titanxxh.com/)

# Open Agricola

[English](README.md) | [中文](README_zh.md)

Open Agricola 项目的目标是支持全部的 Agricola 扩展。目前支持的包括：
- 修订版 A–H 全部 1392 张卡牌
- Parent Cards
- Through the Seasons
- Farmers of the Moor

同时希望为玩家实现新的扩展提供良好的基础设施（参考卡牌工坊功能）。

> 冷知识：截至目前，本repo所有代码均由AI agent产出。

[![CI](https://github.com/titanxxh/open-agricola/actions/workflows/ci.yml/badge.svg)](https://github.com/titanxxh/open-agricola/actions)
[![Pages Deploy](https://github.com/titanxxh/open-agricola/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/titanxxh/open-agricola/actions/workflows/deploy-pages.yml)
[![License: Apache 2.0](https://img.shields.io/github/license/titanxxh/open-agricola)](LICENSE)
[![Live Demo](https://img.shields.io/badge/demo-live-success)](https://open-agricola.titanxxh.com/)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20Me-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/titanxxh)
[![爱发电](https://img.shields.io/badge/爱发电-支持titanxxh-946ce6)](https://afdian.com/a/titanxxh)

> **免责声明**：Open Agricola 是一款爱好者自制的实现。Agricola © Uwe Rosenberg / Lookout Spiele / Z-Man Games。本项目与相关权利人没有隶属关系，也不代表其认可。Special Edition 扩展（F、G、H 牌组）的游戏文字内容，已通过邮件获得出版社 Awaken Realms（AR）的非商业许可，见 [NOTICE](NOTICE)。

## Features

- 后端权威 + WebSocket 实时多人同步
- **重绘的生动版图** — 行动版图有田园、河谷、村庄三种画风，可随时切换。行动格配有动态场景，动画可以关闭
- 单人对局、2–6 人房间，以及同一设备上的热座对局
- 自选修订版牌组、simultaneous draft、由已合入工坊卡组成的 Community Deck
- 卡牌百科，对局中也能查阅
- 逐步回放，对局结束后公开保留 7 天
- **LLM-Assisted Card Design** — 浏览器内调用 LLM 设计自定义卡牌，自动生成农场主画风的卡牌图片和**实现代码**；配置 GitHub 集成后可从工坊提交 PR

## Live Demo

https://open-agricola.titanxxh.com/

![Open Agricola 村庄画风的对局截图](docs/assets/gameplay-screenshot.webp)

三种版图画风，从左到右依次为田园、河谷、村庄：

![田园、河谷、村庄三种画风的行动版图](docs/assets/board-styles.webp)

## Quick Start

前置：Node.js 24.15+（不支持 Node 25 线，详见 `engines`）与 pnpm（项目 `package.json` 的 `packageManager` 字段已锁定 pnpm 版本）。`canvas` 等原生依赖按 Node ABI 编译，用更低版本启动会出现 `NODE_MODULE_VERSION` 不匹配。

`canvas` 从源码编译，需要先装系统库与编译工具链，否则 `pnpm install` 会失败：

```bash
# Debian / Ubuntu
sudo apt-get install -y build-essential pkg-config python3 \
  libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libpixman-1-dev

# macOS
brew install pkg-config cairo pango libpng jpeg giflib librsvg pixman
```

还需安装 Docker Engine 和 Compose。启动器自动准备持久化的本机 PostgreSQL 和私有 S3，无需申请外部服务；`./restart-local.sh --instances 2` 在同机启动两个应用进程。`pnpm run verify` 为浏览器测试分配独立数据库 / 资源命名空间与端口。以后切换外部连接仍需迁移并验证数据，见[部署说明](docs/HOW_TO_DEPLOY.md)。

```bash
pnpm install
./restart-local.sh    # 在 127.0.0.1 上启动后端 (5175) + 前端 (5173)
./restart-local.sh --intranet   # 改绑局域网 IP，同网段其他机器可访问
./restart-local.sh --preview --tailscale   # 在 Tailscale IPv4 上提供预览，访问启动器输出的链接
```

常用验证命令：

```bash
pnpm test:fast
pnpm run lint
pnpm run build
```

CI 根据 PR 或 main 的完整改动选择检查。本地调试使用 `pnpm verify focus <file.test.ts>`，需要时可主动运行 `pnpm verify prepush`，覆盖完整 fast 和 lint。发版需要固定候选 SHA 的完整验证回执，见[发布证据契约](docs/HOW_TO_DEPLOY.md#release-evidence-contract)。范围规则和命令见 [CI 操作说明](docs/operations/ci-checks.md)。

## URL Parameters

| 参数 | 说明 |
|---|---|
| `player=p1` / `player=p2` | 锁定玩家视角 |
| `transport=ws` | 启用 WebSocket 实时同步 |
| `room=<id>` | 加入指定房间 |
| `maxPlayers=1..6` | 创建 WS 房间时设置人数；`1` 为单人对局 |
| `soloHandMode=choose-7` | 单人对局自选起始手牌，不随机发牌 |
| `hotseat=1` | 创建同一设备上的热座对局 |
| `deckIds=A,B,F` | 创建 WS 房间时只用列出的修订版牌组（`A`–`H`）|
| `draftMode=simultaneous` | 创建 WS 房间时启用 simultaneous draft |
| `draftPoolSize=7..10` | 设置 draft 每类牌池大小 |
| `enableCommunityDeck=true` | 创建 WS 房间时加入 Community Deck |
| `enableParentCards=true` | 创建 WS 房间时启用 Parent Cards |
| `draftParents=false` | 随机分发 Parent Cards，不由玩家选择 |
| `enableThroughTheSeasons=true` | 创建 WS 房间时启用 Through the Seasons |
| `enableFarmersOfTheMoor=true` | 创建 WS 房间时启用 Farmers of the Moor |
| `enableMoorBalanceRules=true` | 启用 Moor 平衡规则，须同时设置 `enableFarmersOfTheMoor=true` |
| `allowIncompleteFarmersOfTheMoorMinorDeal=true` | Farmers of the Moor 小改良池不完整时仍允许开局 |
| `enableSnakeOpening=true` | 创建 WS 房间时启用蛇形开局 |
| `devMode=1` | 在固定 dev 房间或 embedded sandbox 启用开发者面板 |
| `page=workshop` | 打开工坊页面 |
| `page=encyclopedia` | 打开卡牌百科 |
| `page=login` | 强制跳登录页（认证后默认跳大厅）|

## Project Structure

```
shared/    前后端共用：领域模型、引擎、卡牌、行动、协议
server/    后端：HTTP + WebSocket，权威状态
client/    前端：React UI、transport 抽象、hooks
docs/      架构、部署、平台设计、卡牌进度
```

## Tech Stack

![Node](https://img.shields.io/badge/node-24.15%2B-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-6-blue)
![React](https://img.shields.io/badge/React-19-61dafb)
![Vite](https://img.shields.io/badge/Vite-8-646cff)
![pnpm](https://img.shields.io/badge/pnpm-10-f69220)

后端 Node.js + WebSocket + PostgreSQL（pg）及私有 S3 兼容存储；前端 React 19 + Vite 8 + TypeScript。

## Documentation

| Topic | Doc |
|---|---|
| Architecture | [docs/ARCHITECTURE_zh.md](docs/ARCHITECTURE_zh.md) |
| Deployment | [docs/HOW_TO_DEPLOY_zh.md](docs/HOW_TO_DEPLOY_zh.md) |
| Platform & Workshop | [docs/PLATFORM_DESIGN_zh.md](docs/PLATFORM_DESIGN_zh.md) |
| Card Authoring | [docs/CARD_AUTHORING_zh.md](docs/CARD_AUTHORING_zh.md) |
| Card Test Template | [docs/CARD_TEST_TEMPLATE_zh.md](docs/CARD_TEST_TEMPLATE_zh.md) |
| 卡牌实现现状 | [docs/card_implementation_status_zh.md](docs/card_implementation_status_zh.md) |
| Custom Card Sandbox | [docs/CUSTOM_CARD_SANDBOX_zh.md](docs/CUSTOM_CARD_SANDBOX_zh.md) |
| Community Cards | [docs/community_cards.md](docs/community_cards.md) |
| CI Checks | [docs/operations/ci-checks.md](docs/operations/ci-checks.md) |

## Contributing

PRs welcome. 开发环境、测试、commit 与 PR 规范见 [CONTRIBUTING_zh.md](CONTRIBUTING_zh.md)。AI agent 从 [AGENTS.md](AGENTS.md) 开始。安全漏洞请按 [SECURITY_zh.md](SECURITY_zh.md) 私下报告。

## 支持项目

Open Agricola 免费游玩，没有任何付费内容。**赞助收入全部用于维持公开服务器的运行**——后端 VPS 和异机备份机的托管费用。这不是给开发者的打赏，而是让线上对局能一直开着。

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/titanxxh)

<a href="https://afdian.com/a/titanxxh"><img width="180" src="https://pic1.afdiancdn.com/static/img/welcome/button-sponsorme.png" alt="爱发电"></a>

## License

项目原创软件采用 [Apache 2.0](LICENSE)。第三方卡面文字、美术与商标不在授权范围内；权利归属和下架联系方式见 [NOTICE](NOTICE)。
