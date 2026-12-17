# Yumi Code app

English | [中文](README.zh.md)

Yumi Code's interface, for the web and the desktop, started from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT license), at upstream commit [`5cbf6b8d61`](https://github.com/deepseek-ai/deepseek-harness/commit/5cbf6b8d614020bb10f4c1343b0f26c61a40767f). The first commit of this repository is that upstream tree unchanged; every change made for Yumi Code follows as its own commit.

The agent harness the app runs is the `yumi-code` binary published in [Yumi-Lab/Yumi-code-cli](https://github.com/Yumi-Lab/Yumi-code-cli). Each turn is handed to that binary, so a harness update reaches the app without rebuilding it.

The interface keeps the upstream **everything-is-a-plugin** architecture, powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

## Preview

Yumi Code is in preview. Its features and plugin APIs will keep changing until they settle.

Review the [safety notice](SAFETY.md) before running the project.

## Run

### Install and launch the web UI

```sh
curl -fsSL https://raw.githubusercontent.com/Yumi-Lab/yumi-code-app/main/install.sh | sh
```

The installer needs git, a C compiler (on macOS, the Xcode Command Line Tools: `xcode-select --install`) and a Node.js version within the `engines.node` range of [package.json](package.json). When git or Node is missing, it says what to install and stops; it never installs Node itself. It clones the app into `~/.yumi-code/app`, runs the pnpm version named in `packageManager` through corepack (installing corepack with npm on Node 25 and later, which no longer ship it), installs the dependencies, builds the app, and writes a `yumi-code-web` launcher in `~/.local/bin`, or in `/usr/local/bin` when `~/.local/bin` is not on `PATH`.

On macOS, the build also compiles the Computer Use animator, whose Swift package needs a Swift toolchain newer than 6.0.3. With an older one, the build stops there; skip the animator and run the installer again:

```sh
curl -fsSL https://raw.githubusercontent.com/Yumi-Lab/yumi-code-app/main/install.sh | YUMI_SKIP_ANIMATOR=1 sh
```

Start the web UI:

```sh
yumi-code-web
```

It opens the UI in the default browser. Useful options:

- `--port <port>`: the listen port; `0` lets the system pick a free one.
- `--no-open`: do not open the browser.
- `--host <address>`: the bind address, one IPv4 or IPv6 address of a local interface; wildcard addresses are refused.

`yumi-code-web --help` lists the others.

The first turn needs a Yumi account: the harness starts no agent without one. Sign in from the account screen the app shows (a new e-mail address creates the account), or set `YUMI_ACCOUNT_KEY` to an account key before starting `yumi-code-web`.

To update, run the installer again: it pulls the latest app and rebuilds it.

To uninstall, delete the app and its launcher:

```sh
rm -rf ~/.yumi-code/app
rm -f ~/.local/bin/yumi-code-web /usr/local/bin/yumi-code-web
```

The app's data (sessions, settings and the downloaded harness) stays in `~/.dsh`; delete that folder too to remove everything.

### Run from source

The app hands each turn to the Yumi Code harness. It downloads the binary for your platform (`yumi-code-<os>-<arch>`, for example `yumi-code-darwin-arm64`) from the [latest Yumi-code-cli release](https://github.com/Yumi-Lab/Yumi-code-cli/releases/latest), checks it against the release's `.sha256` file, refuses it if the digest differs, and installs it in `~/.dsh/bin` (or `$DSH_HOME/bin`). Offline, the copy installed earlier keeps working. To run a harness of your own, set `harnessCommand` on the profile's `agent-loop` entry to its path.

```sh
git clone https://github.com/Yumi-Lab/yumi-code-app.git
cd yumi-code-app
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` prepares the repository artifacts. `pnpm dsh web` uses those built artifacts without rebuilding. The `dsh` command, the `DSH_HOME` variable and the `@deepseek-ai/dsh-*` package names keep their upstream names.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

For agents, follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE), as upstream; the upstream copyright notice is kept in [LICENSE](LICENSE).

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
