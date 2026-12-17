# Yumi Code app

[English](README.md) | 中文

Yumi Code 的界面（网页版与桌面版）基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT 许可证）开发，起点为上游提交 [`5cbf6b8d61`](https://github.com/deepseek-ai/deepseek-harness/commit/5cbf6b8d614020bb10f4c1343b0f26c61a40767f)。本仓库的第一个提交即为该上游代码树，未作任何改动；为 Yumi Code 所做的每项修改都作为独立提交跟在其后。

应用运行的智能体框架是发布在 [Yumi-Lab/Yumi-code-cli](https://github.com/Yumi-Lab/Yumi-code-cli) 的 `yumi-code` 二进制文件。每一轮对话都交给该二进制执行，因此框架更新无需重新构建应用即可生效。

界面沿用上游的**一切皆插件**架构，由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)。

## 预览

Yumi Code 处于预览阶段，其功能与插件 API 在稳定之前仍会持续变化。

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

## 运行

<a id="run-from-source"></a>

### 从源码运行

应用把每一轮交给 Yumi Code 框架执行。它会从 [Yumi-code-cli 最新发布](https://github.com/Yumi-Lab/Yumi-code-cli/releases/latest) 下载对应平台的文件（`yumi-code-<os>-<arch>`，例如 `yumi-code-darwin-arm64`），用发布中的 `.sha256` 文件校验，摘要不符即拒绝，并安装到 `~/.dsh/bin`（或 `$DSH_HOME/bin`）。离线时，之前安装的副本继续可用。若要使用自己的框架，在配置的 `agent-loop` 条目中把 `harnessCommand` 设为其路径。

```sh
git clone https://github.com/Yumi-Lab/yumi-code-app.git
cd yumi-code-app
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` 会准备仓库产物。`pnpm dsh web` 会直接使用这些已构建产物，不会重新构建。`dsh` 命令、`DSH_HOME` 变量以及 `@deepseek-ai/dsh-*` 包名沿用上游名称。

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 许可证

[MIT](LICENSE)，与上游相同；上游版权声明保留在 [LICENSE](LICENSE) 中。

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
