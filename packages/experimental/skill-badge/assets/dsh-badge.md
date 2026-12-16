# Yumi Code Badge

Add the official “powered by Yumi Code” badge without recreating or restyling it.

## Assets

- Local PNG: [`dsh-badge.png`](dsh-badge.png), 888×120 source image; render at 148×20
- Shields.io image URL: `{{imageUrl}}`
- Project URL: `{{projectUrl}}`

## Markdown

Use this linked badge in Markdown:

```markdown
[![]({{imageUrl}})]({{projectUrl}})
```

If attribution should not be linked, use:

```markdown
![]({{imageUrl}})
```

## Usage rules

- For GitHub or GitLab Markdown, use the Shields.io URL and link it to the project URL unless the user asks for an unlinked image.
- For Feishu and other systems that import remote images unreliably, upload `dsh-badge.png` from this skill directory instead of generating another badge.
- Preserve the badge's 148×20 dimensions and aspect ratio.
- Place the badge at the end of the attributed document or section unless the user specifies another position.
- Do not substitute another color, logo, label, or project URL.
