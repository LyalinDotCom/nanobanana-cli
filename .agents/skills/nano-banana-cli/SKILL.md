---
name: nano-banana-cli
description: Use this skill when working with the npm-based Nanobanana CLI in this repo for Gemini image generation, image editing, and local image utilities. It explains how to build or install the CLI, set the required API key through auth, default to the banana2 model, and discover the full command surface with nanobanana help or nanobanana docs.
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
node dist/cli.js help
```

If you want the binary on PATH from the clone:

```bash
cd nanobanana-cli
npm install
npm link
nanobanana help
```

Persist the API key with:

```bash
nanobanana auth set-api-key
```

If the binary is not on PATH yet:

```bash
node dist/cli.js auth set-api-key
```

For sandboxed or test environments, the config directory can be overridden with:

```bash
export NANOBANANA_CONFIG_DIR=/tmp/nanobanana-config
```

## Discovery

Primary discovery commands:

```bash
nanobanana help
nanobanana docs
```

Fallback when the binary is not installed:

```bash
node dist/cli.js help
node dist/cli.js docs
```

Use `--help` on the root command or any subcommand for narrower help.

## Main commands

- `generate`: prompt-only Gemini image generation
- `edit`: Gemini image editing with prompt + input images
- `icon`: generate a base icon with Gemini and resize to multiple icon sizes
- `texture`: generate seamless textures or repeatable surfaces
- `transform`: local resize, crop, rotate, flip, flop
- `alpha make`: remove a background color and save transparent PNG
- `alpha inspect`: inspect alpha/transparency details
- `montage`: combine multiple images into a strip or grid
- `auth`: API key management
- `config`: persistent config inspection
- `docs`: full manual
- `version`: version/runtime info

## Command patterns

Basic generation:

```bash
nanobanana generate "a robot playing guitar" -o robot.png
```

Image editing with references:

```bash
nanobanana edit "make it watercolor" -i photo.jpg -o watercolor.png
```

Grounded generation:

```bash
nanobanana generate "today's weather poster for New York" --ground-web -o weather.png
```

3.1 image-search grounding:

```bash
nanobanana edit "make this butterfly more scientifically accurate" -i butterfly.png --ground-image -o butterfly-accurate.png
```

Pro model:

```bash
nanobanana generate "designer perfume bottle" -m pro --image-size 4K -o bottle.png
```

Scripted multi-turn editing:

```bash
nanobanana edit "Create a colorful infographic about photosynthesis" -i draft.png -o photo.png --history-out photo-history.json
nanobanana edit "Translate the infographic to Spanish and keep everything else the same" -i photo.png -o photo-es.png --history-in photo-history.json --history-out photo-history.json
```

## Agent guidance

- Prefer `banana2` unless the task explicitly calls for `pro` or `2.5`
- Use `nanobanana help` first for short discovery and `nanobanana docs` for the full manual
- If the CLI is not built yet, run `npm install` in `nanobanana-cli/`
- If the binary is not on PATH, use `node dist/cli.js ...`
- Use `nanobanana auth set-api-key` instead of relying on repo-local `.env` files
- For repository verification, use `npm run smoke:manual -- --local-only` for local-only checks or `npm run smoke:manual` for a retained full artifact pass under `tmp/manual-smoke/`
