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

<a id="install-and-launch-the-web-ui"></a>

### 安装并启动 Web 界面

```sh
curl -fsSL https://raw.githubusercontent.com/Yumi-Lab/yumi-code-app/main/install.sh | sh
```

安装脚本需要 git、C 编译器（macOS 上为 Xcode 命令行工具：`xcode-select --install`），以及符合 [package.json](package.json) 中 `engines.node` 范围的 Node.js 版本。缺少 git 或 Node 时，它会说明需要安装什么并停止；它从不自行安装 Node。它把应用克隆到 `~/.yumi-code/app`，通过 corepack 运行 `packageManager` 指定的 pnpm 版本（Node 25 及更高版本不再自带 corepack，此时会用 npm 安装它），安装依赖、构建应用，并在 `~/.local/bin` 写入启动器 `yumi-code-web`；若 `~/.local/bin` 不在 `PATH` 中，则写入 `/usr/local/bin`。

在 macOS 上，构建还会编译 Computer Use 动画组件，其 Swift 包需要高于 6.0.3 的 Swift 工具链。工具链较旧时，构建会在此停止；请跳过该组件并再次运行安装脚本：

```sh
curl -fsSL https://raw.githubusercontent.com/Yumi-Lab/yumi-code-app/main/install.sh | YUMI_SKIP_ANIMATOR=1 sh
```

启动 Web 界面：

```sh
yumi-code-web
```

它会在默认浏览器中打开界面。常用选项：

- `--port <port>`：监听端口；传 `0` 由系统挑选空闲端口。
- `--no-open`：不打开浏览器。
- `--host <address>`：绑定地址，须为本机某个网络接口的 IPv4 或 IPv6 地址；通配地址会被拒绝。

`yumi-code-web --help` 列出其余选项。

第一轮需要 Yumi 账号：没有账号，框架不会启动任何智能体。请在应用显示的账号界面登录（新的电子邮件地址会创建账号），或在启动 `yumi-code-web` 前把 `YUMI_ACCOUNT_KEY` 设为账号密钥。

如需更新，再次运行安装脚本即可：它会拉取最新的应用并重新构建。

如需卸载，删除应用及其启动器：

```sh
rm -rf ~/.yumi-code/app
rm -f ~/.local/bin/yumi-code-web /usr/local/bin/yumi-code-web
```

应用数据（会话、设置和下载的框架）保存在 `~/.dsh` 中；如需全部清除，也请删除该文件夹。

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
