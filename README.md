# Nanobanana CLI

`nanobanana` is an npm-installed CLI for:

- Gemini image generation and image editing with the official Google GenAI SDK
- Gemini 2.5, Gemini 3.1, and Gemini 3 Pro image models
- Local image utilities like transform, alpha cleanup, and image montage

Default model: `banana2` (`gemini-3.1-flash-image-preview`)

## Install

Recommended if published:

```bash
npm install -g @lyalindotcom/nanobanana-cli
nanobanana help
```

Without a global install:

```bash
npx @lyalindotcom/nanobanana-cli help
```

From a repo clone:

```bash
cd nanobanana-cli
npm install
node dist/cli.js help
```

If you want the command on your PATH from a clone:

```bash
npm link
nanobanana help
```

## First Run

Gemini-backed commands require an API key.

Recommended:

```bash
nanobanana auth set-api-key
```

Supported env vars:

- `GEMINI_API_KEY`
- `NANOBANANA_API_KEY`
- `GOOGLE_API_KEY`

If you are running from a repo clone and have not linked the binary yet:

```bash
node dist/cli.js auth set-api-key
node dist/cli.js help
```

## Discovery

Primary discovery commands:

```bash
nanobanana help
nanobanana docs
nanobanana --help
```

If the binary is not on your PATH yet:

```bash
node dist/cli.js help
node dist/cli.js docs
```

## Models

- `banana2`, `3.1` -> `gemini-3.1-flash-image-preview`
- `banana`, `2.5` -> `gemini-2.5-flash-image`
- `pro` -> `gemini-3-pro-image-preview`
- raw Gemini model IDs are accepted

Recommendation:

- use `banana2` by default
- use `pro` for higher-fidelity asset work and 4K workflows
- use `banana` / `2.5` only when you explicitly want the 2.5 image model

## Command Groups

### Create

- `generate`: prompt-only image generation
- `edit`: prompt + input-image editing
- `icon`: icon generation in multiple sizes
- `texture`: seamless textures and repeatable surfaces

### Image tools

- `transform`: local resize, crop, rotate, flip, flop
- `alpha make`: remove a background color and save transparent PNG
- `alpha inspect`: inspect alpha/transparency details
- `montage`: combine multiple images into a strip or grid

### Setup and discovery

- `auth`: API key management
- `config`: config inspection
- `docs`: full manual
- `help`: short discovery help
- `version`: version/runtime info

## Commands

### `generate`

Generate images from text prompts only.

Key flags:

- `-o, --output`
- `-m, --model`
- `--aspect-ratio`
- `--image-size`
- `--ground-web`
- `--ground-image`
- `--thinking-level`
- `--include-thoughts`
- `--thoughts-dir`
- `--json`

Examples:

```bash
nanobanana generate "a robot playing guitar" -o robot.png
nanobanana generate "today's weather poster for New York" --ground-web -o weather.png
nanobanana generate "designer perfume bottle" -m pro --image-size 4K -o bottle.png
```

### `edit`

Edit images with a prompt and one or more input images.

Key flags:

- `-o, --output`
- `-i, --input` repeatable
- `-m, --model`
- `--aspect-ratio`
- `--image-size`
- `--ground-web`
- `--ground-image`
- `--thinking-level`
- `--include-thoughts`
- `--thoughts-dir`
- `--history-in`
- `--history-out`
- `--json`

Examples:

```bash
nanobanana edit "make it watercolor" -i photo.jpg -o watercolor.png
nanobanana edit "group photo of these people" -i p1.png -i p2.png -o group.png
nanobanana edit "translate this infographic to Spanish" -i infographic.png -o es.png
```

History-based multi-turn editing:

```bash
nanobanana edit "Create a colorful infographic about photosynthesis" -i draft.png -o photo.png --history-out photo-history.json
nanobanana edit "Translate the infographic to Spanish and keep everything else the same" -i photo.png -o photo-es.png --history-in photo-history.json --history-out photo-history.json
```

### `icon`

Generate a base icon with Gemini, then resize it into multiple icon outputs.

```bash
nanobanana icon "coffee cup logo" -o ./icons/
nanobanana icon "settings gear" -o ./icons/ --sizes 16,32,64,128
nanobanana icon "play button" -o ./icons/myapp_{size}.png --style flat --background white
```

### `texture`

Generate seamless textures and repeatable surfaces.

```bash
nanobanana texture "hexagon grid" -o hex.png
nanobanana texture "oak wood grain" -o wood.png --type texture
nanobanana texture "vintage roses" -o roses.png --type wallpaper --style floral
```

### `transform`

Apply local image transforms.

```bash
nanobanana transform photo.jpg -o thumb.jpg --resize 200x200
nanobanana transform image.png -o cropped.png --crop 100,50,400,300
nanobanana transform input.png -o output.png --crop 0,0,800,600 --resize 400x300 --rotate 45
```

### `alpha make`

Remove a background color and save a transparent PNG.

```bash
nanobanana alpha make sprite.png -o sprite-clean.png
nanobanana alpha make icon.png -o icon-clean.png --color black --tolerance 15
```

### `alpha inspect`

Inspect alpha usage and background characteristics.

```bash
nanobanana alpha inspect sprite.png
nanobanana alpha inspect sprite.png --json
```

### `montage`

Combine multiple images into a strip or grid.

```bash
nanobanana montage frame1.png frame2.png frame3.png -o spritesheet.png
nanobanana montage top.png middle.png bottom.png -o stacked.png --direction vertical
nanobanana montage a.png b.png c.png d.png -o grid.png --direction grid --columns 2
```

### `auth`

Manage API key authentication.

Subcommands:

- `nanobanana auth set-api-key [key]`
- `nanobanana auth clear-api-key`
- `nanobanana auth status`

Examples:

```bash
nanobanana auth set-api-key
nanobanana auth status
```

### `config`

Inspect persistent user-level configuration.

Subcommands:

- `nanobanana config path`
- `nanobanana config show`

Examples:

```bash
nanobanana config path
nanobanana config show
```

Config file location:

- macOS: `~/Library/Application Support/nanobanana/config.json`
- Windows: `%APPDATA%\\nanobanana\\config.json`
- Linux: `$XDG_CONFIG_HOME/nanobanana/config.json` or `~/.config/nanobanana/config.json`

Override for tests or sandboxed environments:

```bash
export NANOBANANA_CONFIG_DIR=/tmp/nanobanana-config
```

### `docs`

Print the full manual in one command.

```bash
nanobanana docs
```

### `version`

Print the CLI version and runtime info.

```bash
nanobanana version
```

## Local Development

```bash
npm install
npm run check
npm run build
node dist/cli.js help
```

## Manual Smoke Pass

For an occasional full manual test run that keeps its artifacts:

```bash
npm run smoke:manual
```

That command:

- writes a retained run folder under `tmp/manual-smoke/<timestamp>/`
- keeps fixtures, generated images, local-tool outputs, logs, and a `MANUAL-SMOKE.md` report
- updates `tmp/manual-smoke/LATEST.txt` to point at the newest run

If you want to exercise only local image tools without spending API calls:

```bash
npm run smoke:manual -- --local-only
```

If you want to add a grounded generation step or switch models:

```bash
npm run smoke:manual -- --with-grounding
npm run smoke:manual -- --model pro
```

The manual smoke pass covers:

- `generate`
- `edit` with a saved history follow-up
- `texture`
- `icon`
- `transform`
- `alpha make`
- `alpha inspect`
- `montage`

## Notes

- This CLI uses the official Google SDK: `@google/genai`
- It does not depend on inference.sh or the MCP reference code in `.ref`
- `banana2` is the recommended default model unless you explicitly need `pro` or `2.5`
