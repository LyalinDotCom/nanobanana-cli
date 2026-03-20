# Nanobanana CLI

`nanobanana` is an npm-installed CLI for:

- Gemini image generation and editing with the official Google GenAI SDK
- Gemini 2.5, Gemini 3.1, and Gemini 3 Pro image models
- Local image utilities like resize, crop, transparency cleanup, and image combining

Default model: `banana2` (`gemini-3.1-flash-image-preview`)

## Install

Recommended if published:

```bash
npm install -g @lyalindotcom/nanobanana-cli
nanobanana docs
```

Without a global install:

```bash
npx @lyalindotcom/nanobanana-cli docs
```

From a repo clone:

```bash
cd nanobanana-cli
npm install
node dist/cli.js docs
```

If you want the command on your PATH from a clone:

```bash
npm link
nanobanana docs
```

## First Run

Gemini-backed commands require an API key.

Recommended:

```bash
nanobanana config set-api-key
```

Supported env vars:

- `GEMINI_API_KEY`
- `NANOBANANA_API_KEY`
- `GOOGLE_API_KEY`

If you are running from a repo clone and have not linked the binary yet:

```bash
node dist/cli.js config set-api-key
node dist/cli.js docs
```

## Discovery

These are the two important discovery commands:

```bash
nanobanana docs
nanobanana --help
```

If the binary is not on your PATH yet:

```bash
node dist/cli.js docs
node dist/cli.js --help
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

## Commands

### `generate`

Generate images from text or edit images with reference inputs.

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
nanobanana generate "a robot playing guitar" -o robot.png
nanobanana generate "make it watercolor" -i photo.jpg -o watercolor.png
nanobanana generate "group photo of these people" -i p1.png -i p2.png -o group.png
nanobanana generate "today's weather poster for New York" --ground-web -o weather.png
nanobanana generate "designer perfume bottle" -m pro --image-size 4K -o bottle.png
nanobanana generate "translate this infographic to Spanish" -i infographic.png -o es.png
```

History-based multi-turn editing:

```bash
nanobanana generate "Create a colorful infographic about photosynthesis" -o photo.png --history-out photo-history.json
nanobanana generate "Translate the infographic to Spanish and keep everything else the same" -o photo-es.png --history-in photo-history.json --history-out photo-history.json
```

### `icon`

Generate a base icon with Gemini, then resize it into multiple icon outputs.

Key flags:

- `-o, --output`
- `--sizes`
- `--style`
- `--background`

Examples:

```bash
nanobanana icon "coffee cup logo" -o ./icons/
nanobanana icon "settings gear" -o ./icons/ --sizes 16,32,64,128
nanobanana icon "play button" -o ./icons/myapp_{size}.png --style flat --background white
```

### `pattern`

Generate seamless patterns and textures.

Key flags:

- `-o, --output`
- `--size`
- `--style`
- `--type`

Examples:

```bash
nanobanana pattern "hexagon grid" -o hex.png
nanobanana pattern "oak wood grain" -o wood.png --type texture
nanobanana pattern "vintage roses" -o roses.png --type wallpaper --style floral
```

### `transform`

Apply local image transforms.

Key flags:

- `-o, --output`
- `--resize`
- `--fit`
- `--crop`
- `--rotate`
- `--flip`
- `--flop`

Examples:

```bash
nanobanana transform photo.jpg -o thumb.jpg --resize 200x200
nanobanana transform image.png -o cropped.png --crop 100,50,400,300
nanobanana transform input.png -o output.png --crop 0,0,800,600 --resize 400x300 --rotate 45
```

### `transparent make`

Remove a background color and save a transparent PNG.

Key flags:

- `-o, --output`
- `--color`
- `--tolerance`
- `--overwrite`

Examples:

```bash
nanobanana transparent make sprite.png -o sprite-clean.png
nanobanana transparent make icon.png -o icon-clean.png --color black --tolerance 15
```

### `transparent inspect`

Inspect alpha usage and background characteristics.

Examples:

```bash
nanobanana transparent inspect sprite.png
nanobanana transparent inspect sprite.png --json
```

### `combine`

Combine multiple images into a strip or grid.

Key flags:

- `-o, --output`
- `--direction`
- `--gap`
- `--columns`
- `--align`
- `--background`

Examples:

```bash
nanobanana combine frame1.png frame2.png frame3.png -o spritesheet.png
nanobanana combine top.png middle.png bottom.png -o stacked.png --direction vertical
nanobanana combine a.png b.png c.png d.png -o grid.png --direction grid --columns 2
```

### `config`

Manage persistent user-level configuration.

Subcommands:

- `nanobanana config path`
- `nanobanana config show`
- `nanobanana config set-api-key [key]`
- `nanobanana config clear-api-key`

Examples:

```bash
nanobanana config set-api-key
nanobanana config show
nanobanana config path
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
node dist/cli.js docs
```

## Notes

- This CLI uses the official Google SDK: `@google/genai`
- It does not depend on inference.sh or the MCP reference code in `.ref`
- `banana2` is the recommended default model unless you explicitly need `pro` or `2.5`
