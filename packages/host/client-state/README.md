---
description: "Host-kept browser preferences: each owner page opens with the saved client state, and the owner-only save route merges the page's changed keys into it under the DSH home."
kind: "package-reference"
---

# @deepseek-ai/dsh-host-client-state

English | [中文](README.zh.md)

## Summary

Yumi Code keeps browser preferences on the Host instead of in the browser's Web Storage. This plugin writes the owner's saved entries into every page it renders for the owner and merges the owner's changes posted to `POST /api/client-state` into one JSON file under the DSH home. The browser half is `clientState` in [`@deepseek-ai/dsh-client-store`](../../client/store/README.md).

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount the row with the file that holds the entries:

```yaml
- id: client-state
  name: '@deepseek-ai/dsh-host-client-state'
  config:
    file: !!js dshHomePath('state', 'client-state.json')
```

A save body names the keys a page changed since its previous save: `{ "set": { key: value }, "remove": [key] }`. A body that is not JSON, carries a field other than `set` and `remove`, holds a non-string value or key, or exceeds the size limit is refused with status 422 and `{ error: { code, message, location, doc } }`, where `location` names the faulty field, for example `["body", "set", "theme"]` or `["body", "remove", 2]`, and `doc` links to the error's entry on the documentation page the Host serves at `GET /api/client-state/docs`, built on the advertised root (`publicUrl`, or the listener origin). Codes: `client-state/invalid-body`, `client-state/too-large`; a file that cannot be written answers 500 with `client-state/write-failed`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin reads the file once at start. A `webserver/index-inject` listener adds the current entries as a page global for owner pages only. The exact Fetch route on the shared API channel accepts owner Peers only, validates the body, merges it into the current entries, and replaces the file whole through a temporary file and a rename; saves merge in arrival order.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin, body validation, file load and save |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Client store](../../client/store/README.md) — the browser half and the stores that persist through it.
- [Web server](../webserver/README.md) — the index injection table this plugin contributes to.

-----

<a id="model-experience"></a>
## Model Experience

None, as the plugin stores browser preferences and registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **One set per Host** — the owner's pages share one set; when two open pages write the same key, the later save wins.
- **No cross-page events** — a change in one page does not reach another open page until it reloads.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
