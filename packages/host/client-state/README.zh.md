---
description: "由 Host 保存的浏览器偏好：每个所有者页面打开时带有已保存的客户端状态，仅所有者可用的保存路由把页面改动的键合并到 DSH home 中。"
kind: "package-reference"
---

# @deepseek-ai/dsh-host-client-state

[English](README.md) | 中文

## 概述

Yumi Code 把浏览器偏好保存在 Host 上，而不是浏览器的 Web Storage 中。本插件把所有者已保存的条目写入它为所有者渲染的每个页面，并把所有者发往 `POST /api/client-state` 的改动合并到 DSH home 下的一个 JSON 文件。浏览器一侧是 [`@deepseek-ai/dsh-client-store`](../../client/store/README.zh.md) 中的 `clientState`。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

挂载这一行，并指定保存条目的文件：

```yaml
- id: client-state
  name: '@deepseek-ai/dsh-host-client-state'
  config:
    file: !!js dshHomePath('state', 'client-state.json')
```

保存请求体列出页面自上次保存以来改动的键：`{ "set": { key: value }, "remove": [key] }`。请求体不是 JSON、含有 `set` 和 `remove` 以外的字段、含有非字符串的值或键，或超过大小上限时，以状态 422 和 `{ error: { code, message, location, doc } }` 拒绝，`location` 指出出错的字段，例如 `["body", "set", "theme"]` 或 `["body", "remove", 2]`；`doc` 链接到 Host 在 `GET /api/client-state/docs` 提供的文档页中该错误的条目，基于对外公布的根地址（`publicUrl`，或监听地址）生成。错误码：`client-state/invalid-body`、`client-state/too-large`；文件无法写入时返回 500 和 `client-state/write-failed`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

插件启动时读取一次文件。`webserver/index-inject` 监听器仅为所有者页面把当前条目作为页面全局变量加入。共享 API 通道上的精确 Fetch 路由只接受所有者 Peer，校验请求体，把它合并到当前条目，并通过临时文件加重命名整体替换文件；保存按到达顺序合并。

| 文件 | 作用 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件、请求体校验、文件读取与保存 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [客户端 store](../../client/store/README.zh.md) — 浏览器一侧，以及通过它持久化的 store。
- [Web 服务器](../webserver/README.zh.md) — 本插件写入的页面注入表。

-----

<a id="model-experience"></a>
## 模型体验

无，因为本插件保存浏览器偏好，不注册任何面向模型的内容。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **每个 Host 一组** — 所有者的页面共享一组条目；两个打开的页面写同一个键时，后保存者生效。
- **无跨页面事件** — 一个页面中的更改不会到达另一个已打开的页面，直到它重新加载。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
