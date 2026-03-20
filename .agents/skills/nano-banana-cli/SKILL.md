---
name: nano-banana-cli
description: Use this skill when working with the npm-based Nanobanana CLI in this repo for Gemini image generation, image editing, and local image utilities. It explains how to build or install the CLI, set the required API key, default to the banana2 model, and discover the full command surface with nanobanana docs or node dist/cli.js docs.
---

# Nano Banana CLI

Use this skill when you need to work with the npm CLI in this repo instead of calling the Gemini image API directly.

The CLI is in:

- `nanobanana-cli/`

It uses the official Google SDK:

- `@google/genai`

Do not use the `.ref` MCP example as the product implementation. It is only loose reference material.

## Defaults

- API key is required for Gemini-backed commands
- default model is `banana2`
- `banana2` means `gemini-3.1-flash-image-preview`
- use `pro` only when the task specifically needs Gemini 3 Pro Image
- use `banana` / `2.5` only when the task specifically needs Gemini 2.5 Flash Image

## Setup

If the repo is cloned but the binary is not installed on PATH yet:

```bash
cd nanobanana-cli
npm install
node dist/cli.js docs
```

If you want the binary on PATH from the clone:

```bash
cd nanobanana-cli
npm install
npm link
nanobanana docs
```

Persist the API key with:

```bash
nanobanana config set-api-key
```

If the binary is not on PATH yet:

```bash
node dist/cli.js config set-api-key
```

For sandboxed or test environments, the config directory can be overridden with:

```bash
export NANOBANANA_CONFIG_DIR=/tmp/nanobanana-config
```

## Discovery

Primary discovery command:

```bash
nanobanana docs
```

Fallback when the binary is not installed:

```bash
node dist/cli.js docs
```

Use `--help` on the root command or any subcommand for narrower help.

## Main commands

- `generate`: Gemini text-to-image, image editing, grounding, thoughts, and history files
- `icon`: generate a base icon with Gemini and resize to multiple icon sizes
- `pattern`: generate seamless patterns or textures
- `transform`: local resize, crop, rotate, flip, flop
- `transparent make`: remove a background color and save transparent PNG
- `transparent inspect`: inspect alpha/transparency details
- `combine`: combine multiple images into a strip or grid
- `config`: persistent user-level config management
- `docs`: full manual
- `version`: version/runtime info

## Command patterns

Basic generation:

```bash
nanobanana generate "a robot playing guitar" -o robot.png
```

Image editing with references:

```bash
nanobanana generate "make it watercolor" -i photo.jpg -o watercolor.png
```

Grounded generation:

```bash
nanobanana generate "today's weather poster for New York" --ground-web -o weather.png
```

3.1 image-search grounding:

```bash
nanobanana generate "a detailed painting of a Timareta butterfly" --ground-image -o butterfly.png
```

Pro model:

```bash
nanobanana generate "designer perfume bottle" -m pro --image-size 4K -o bottle.png
```

Scripted multi-turn history:

```bash
nanobanana generate "Create a colorful infographic about photosynthesis" -o photo.png --history-out photo-history.json
nanobanana generate "Translate the infographic to Spanish and keep everything else the same" -o photo-es.png --history-in photo-history.json --history-out photo-history.json
```

## Agent guidance

- Prefer `banana2` unless the task explicitly calls for `pro` or `2.5`
- Use `nanobanana docs` first when you need the complete command surface
- If the CLI is not built yet, run `npm install` in `nanobanana-cli/`
- If the binary is not on PATH, use `node dist/cli.js ...`
- Use `nanobanana config set-api-key` instead of relying on repo-local `.env` files
