export const docsText = `Nanobanana CLI Manual

Discovery:
  nanobanana help
  nanobanana --help
  nanobanana <command> --help
  nanobanana docs

Authentication:
  Gemini-backed commands require an API key.
  Recommended: nanobanana auth set-api-key
  Supported env vars: GEMINI_API_KEY, NANOBANANA_API_KEY, GOOGLE_API_KEY
  Default model: banana2 (Gemini 3.1 Flash Image Preview)

Installation and first run:
  With npm:
    npm install -g @lyalindotcom/nanobanana-cli
    nanobanana auth set-api-key
    nanobanana help
    nanobanana generate "a robot playing guitar" -o robot.png

  Without a global install:
    npx @lyalindotcom/nanobanana-cli docs
    npx @lyalindotcom/nanobanana-cli auth set-api-key

Models:
  banana2, 3.1 -> gemini-3.1-flash-image-preview
  banana, 2.5  -> gemini-2.5-flash-image
  pro          -> gemini-3-pro-image-preview
  Raw model IDs are also accepted.

Command groups:

1. Create
   generate  - Prompt-only image generation
   edit      - Prompt + input-image editing workflows
   icon      - Icon generation in multiple sizes
   texture   - Seamless textures and repeatable surfaces

2. Image tools
   transform     - Resize, crop, rotate, flip
   alpha make    - Remove a background color and make it transparent
   alpha inspect - Inspect alpha/transparency details
   montage       - Combine multiple images into a strip or grid

3. Setup and discovery
   auth    - API key management
   config  - Config inspection
   docs    - Full manual
   help    - Short discovery help
   version - Version and runtime info

Examples:

  # First run
  nanobanana auth set-api-key
  nanobanana help

  # Prompt-only image generation
  nanobanana generate "a robot playing guitar" -o robot.png

  # Image editing
  nanobanana edit "add sunglasses" -i face.png -o face-edit.png

  # Multi-image editing
  nanobanana edit "group photo of these people" -i p1.png -i p2.png -o group.png

  # Grounded generation
  nanobanana generate "weather poster for New York today" --ground-web -o weather.png

  # Grounded image search editing
  nanobanana edit "make this butterfly more scientifically accurate" -i butterfly.png --ground-image -o butterfly-accurate.png

  # Save and resume edit history
  nanobanana edit "Create a colorful infographic about photosynthesis" -i draft.png -o photo.png --history-out photo-history.json
  nanobanana edit "Translate the infographic to Spanish and keep everything else the same" -i photo.png -o photo-es.png --history-in photo-history.json --history-out photo-history.json

  # Texture generation
  nanobanana texture "hexagon grid" -o hex.png

  # Alpha cleanup
  nanobanana alpha make sprite.png -o sprite-clean.png
  nanobanana alpha inspect sprite.png

  # Montage
  nanobanana montage frame1.png frame2.png frame3.png -o spritesheet.png
`;
