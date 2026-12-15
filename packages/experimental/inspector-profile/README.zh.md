---
description: "用于原始 Session 日志、聊天节点检查与每轮统计的可选 Web profile 层。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-experimental-inspector-profile

[English](README.md) | 中文

## 概述

启用这个可选组合包，即可在 Sidebar 检查 Session 数据，并增加「统计」会话页签。组合包自身在插件管理器中默认关闭。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

打开**插件**，点击**实验性插件**旁的**更多**并启用**开发者工具**；启用后它也会出现在主列表中。这会为当前 Web profile 选择 `@deepseek-ai/dsh-experimental-inspector-profile`。

「对话」和「轨迹」旁的**统计**页签展示每轮/每步的上下文、耗时、缓存和工具成本，详见[性能视图包](../client-ui-stats/README.zh.md)。从 Sidebar 的新建 tab 菜单或引导页打开**会话数据诊断**。[Session Inspector](../session-inspector/README.zh.md) 提供一个视图，可选择原始数据或对话分组展示形式，初始选中原始数据。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

[`cordis.patch.yml`](cordis.patch.yml) 启用会话数据诊断和「统计」会话视图。每个插件负责自身行为与生命周期。

</details>

-----

<a id="model-experience"></a>
## 模型体验

无，因为本组合包挂载开发者检查插件，不贡献模型上下文。

#### KV Cache 影响

无；本组合包不增加请求内容。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **仅支持 Web** — 检查视图依赖 Web 应用的 Session 服务。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
