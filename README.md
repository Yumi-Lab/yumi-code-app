# Yumi Code app

English | [中文](README.zh.md)

Yumi Code's interface, for the web and the desktop, started from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT license), at upstream commit [`5cbf6b8d61`](https://github.com/deepseek-ai/deepseek-harness/commit/5cbf6b8d614020bb10f4c1343b0f26c61a40767f). The first commit of this repository is that upstream tree unchanged; every change made for Yumi Code follows as its own commit.

The agent harness the app runs is the `yumi-code` binary published in [Yumi-Lab/Yumi-code-cli](https://github.com/Yumi-Lab/Yumi-code-cli). Each turn is handed to that binary, so a harness update reaches the app without rebuilding it.

The interface keeps the upstream **everything-is-a-plugin** architecture, powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

## Preview

Yumi Code is in preview. Its features and plugin APIs will keep changing until they settle.

Review the [safety notice](SAFETY.md) before running the project.

## Run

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
