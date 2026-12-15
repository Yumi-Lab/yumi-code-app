---
description: "Optional Web profile layer for raw Session logs, Chat node inspection, and per-turn statistics."
kind: "package-bundle"
---

# @deepseek-ai/dsh-experimental-inspector-profile

English | [中文](README.zh.md)

## Summary

Enable this optional bundle to inspect Session data in the Sidebar and add the Statistics conversation tab. The bundle itself is off by default in Plugin Manager.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Open **Plugins**, select **More** beside **Experimental plugins**, and enable **Developer tools**; once on, it also appears on the main list. This selects `@deepseek-ai/dsh-experimental-inspector-profile` for the current Web profile.

The **Statistics** tab beside Chat and Trajectory shows per-turn and per-step context, timing, cache, and tool cost; see the [performance view package](../client-ui-stats/README.md). Open **Session log** from the Sidebar's new-tab menu or guide. [Session Inspector](../session-inspector/README.md) provides one view with selectable Raw log and Chat group presentations; Raw log is selected initially.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

[`cordis.patch.yml`](cordis.patch.yml) enables Session Inspector and the Statistics conversation view. Each plugin owns its behavior and lifetime.

</details>

-----

<a id="model-experience"></a>
## Model Experience

None, as this bundle mounts developer inspection plugins without contributing model context.

#### KV Cache effect

None; the bundle adds no request content.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Web only** — the inspection views require the Web application's Session services.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
