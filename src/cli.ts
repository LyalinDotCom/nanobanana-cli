#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

import { Command } from "commander";

import {
  clearApiKey,
  configFilePath,
  maskApiKey,
  readUserConfig,
  resolveApiKey,
  resolveDefaultModel,
  setApiKey,
} from "./config.js";
import { docsText } from "./docs.js";
import { GeminiClient, loadHistory, saveHistory } from "./gemini.js";
import {
  combineImages,
  inspectTransparency,
  makeTransparent,
  resizeImage,
  saveGeneratedBuffer,
  transformImage,
} from "./image.js";
import { CLIError, Formatter } from "./output.js";
import {
  defaultImageSize,
  isValidAspectRatio,
  isValidImageSize,
  listAllAspectRatios,
  listModelAliases,
  resolveModel,
  resolvePatternAspectRatio,
} from "./models.js";

interface GlobalOptions {
  apiKey?: string;
  model?: string;
  json?: boolean;
  quiet?: boolean;
  verbose?: boolean;
  color?: boolean;
}

interface ImageResultOutput {
  path: string;
  format: string;
  size: {
    width: number;
    height: number;
  };
}

interface GeminiActionConfig {
  commandName: "generate" | "edit";
  allowInputs: boolean;
  requireInputs: boolean;
  allowHistory: boolean;
}

const removedCommandGuidance = new Map<string, string>([
  ["pattern", "Use `nanobanana texture ...`."],
  ["transparent", "Use `nanobanana alpha make ...` or `nanobanana alpha inspect ...`."],
  ["combine", "Use `nanobanana montage ...`."],
]);

const program = new Command();

program
  .name("nanobanana")
  .description("AI-powered image generation and image tooling CLI")
  .option("--api-key <key>", "Gemini API key")
  .option(
    "-m, --model <model>",
    `Model alias or full model ID. Aliases: ${listModelAliases().join("; ")}`,
  )
  .option("--json", "Output JSON")
  .option("-q, --quiet", "Suppress non-essential output")
  .option("-v, --verbose", "Verbose output")
  .option("--no-color", "Disable colored output")
  .showSuggestionAfterError()
  .showHelpAfterError();

program.addHelpText(
  "after",
  `

Getting started:
  nanobanana auth set-api-key
  nanobanana help
  nanobanana docs
  nanobanana generate "a robot playing guitar" -o robot.png

Command groups:
  Create:        generate, edit, icon, texture
  Image tools:   transform, alpha, montage
  Setup:         auth, config, docs, version, help
`,
);

addGeminiCommand(
  program
    .command("generate")
    .argument("[prompt...]", "Prompt text. Use - to read from stdin.")
    .description("Generate images from prompts with Gemini image models"),
  { commandName: "generate", allowInputs: false, requireInputs: false, allowHistory: false },
);

addGeminiCommand(
  program
    .command("edit")
    .argument("[prompt...]", "Edit prompt. Use - to read from stdin.")
    .description("Edit images with prompt + one or more input images"),
  { commandName: "edit", allowInputs: true, requireInputs: true, allowHistory: true },
);

program
  .command("icon")
  .argument("<prompt...>", "Icon prompt")
  .description("Generate icons in multiple sizes")
  .requiredOption("-o, --output <path>", "Output directory or file pattern")
  .option("--sizes <values>", "Comma-separated icon sizes", "64,128,256,512")
  .option("--style <style>", "Style: modern, flat, minimal, detailed", "modern")
  .option(
    "--background <background>",
    "Background: transparent, white, black, or #RRGGBB",
    "transparent",
  )
  .action(async (promptParts: string[], options, command) => {
    const formatter = createFormatter(command);
    const startTime = Date.now();
    try {
      const apiKey = requireApiKey(command, formatter, "icon");
      const modelName = resolvedModelName(command);
      const prompt = promptParts.join(" ");
      const sizes = parseIntegerList(options.sizes);
      const style = options.style;
      const background = options.background;

      for (const size of sizes) {
        if (size < 16 || size > 2048) {
          formatter.error("icon", "INVALID_SIZE", `Invalid icon size: ${size}`);
        }
      }

      const client = new GeminiClient(apiKey, modelName);
      formatter.progress(`Generating base icon with ${client.model.spec.id}...`);

      const result = await client.generate({
        model: modelName,
        prompt: buildIconPrompt(prompt, style, background),
        count: 1,
        aspectRatio: "1:1",
        inputPaths: [],
        groundWeb: false,
        groundImage: false,
        includeThoughts: false,
      });

      const baseDir = resolveIconOutputDir(options.output);
      fs.mkdirSync(baseDir, { recursive: true });
      const basePath = path.join(baseDir, "_base_icon.png");
      await saveGeneratedBuffer(result.images[0].data, basePath);

      const outputs: ImageResultOutput[] = [];
      for (const size of sizes) {
        const savePath = resolveIconOutputPath(options.output, size);
        const saved = await resizeImage(basePath, savePath, size, size);
        formatter.imageSaved(saved.path, saved.width, saved.height);
        outputs.push({
          path: saved.path,
          format: saved.format,
          size: { width: saved.width, height: saved.height },
        });
      }
      fs.unlinkSync(basePath);

      formatter.success(
        "icon",
        {
          prompt,
          model: client.model.spec.id,
          style,
          background,
          sizes,
          images: outputs,
        },
        { totalMs: Date.now() - startTime },
      );
    } catch (error) {
      fail(command, "icon", error);
    }
  });

program
  .command("texture")
  .argument("<prompt...>", "Texture prompt")
  .description("Generate seamless textures and repeatable surfaces")
  .requiredOption("-o, --output <file>", "Output file path")
  .option("--size <size>", "Texture tile size WxH", "512x512")
  .option("--style <style>", "Style: geometric, organic, abstract, floral, tech", "")
  .option("--type <type>", "Type: seamless, texture, wallpaper", "texture")
  .action(async (promptParts: string[], options, command) => {
    const formatter = createFormatter(command);
    const startTime = Date.now();
    try {
      const apiKey = requireApiKey(command, formatter, "texture");
      const modelName = resolvedModelName(command);
      const prompt = promptParts.join(" ");
      const [width, height] = parseSize(options.size);
      const aspectRatio = resolvePatternAspectRatio(width, height);

      const client = new GeminiClient(apiKey, modelName);
      formatter.progress(`Generating ${options.type} texture with ${client.model.spec.id}...`);
      const result = await client.generate({
        model: modelName,
        prompt: buildPatternPrompt(prompt, options.type, options.style),
        count: 1,
        aspectRatio,
        inputPaths: [],
        groundWeb: false,
        groundImage: false,
        includeThoughts: false,
      });

      const tempPath = tempFile("texture-base.png");
      await saveGeneratedBuffer(result.images[0].data, tempPath);
      const saved = await transformImage(tempPath, path.resolve(options.output), {
        resize: `${width}x${height}`,
        fit: "cover",
      });
      fs.unlinkSync(tempPath);

      formatter.imageSaved(saved.path, saved.width, saved.height);
      formatter.success(
        "texture",
        {
          prompt,
          model: client.model.spec.id,
          type: options.type,
          style: options.style,
          size: options.size,
          image: {
            path: saved.path,
            format: saved.format,
            size: { width: saved.width, height: saved.height },
          },
        },
        { totalMs: Date.now() - startTime },
      );
    } catch (error) {
      fail(command, "texture", error);
    }
  });

program
  .command("transform")
  .argument("<input>", "Input image")
  .description("Apply local transformations to images")
  .requiredOption("-o, --output <file>", "Output file path")
  .option("--resize <size>", "Resize to WxH or percentage")
  .option("--fit <fit>", "Fit mode: cover, contain, fill, inside, outside", "inside")
  .option("--crop <crop>", "Crop region: left,top,width,height")
  .option("--rotate <degrees>", "Rotation angle in degrees", "0")
  .option("--flip", "Flip vertically")
  .option("--flop", "Flip horizontally (mirror)")
  .action(async (inputPath: string, options, command) => {
    const formatter = createFormatter(command);
    const startTime = Date.now();
    try {
      const absoluteInput = path.resolve(inputPath);
      if (!fs.existsSync(absoluteInput)) {
        formatter.error("transform", "FILE_NOT_FOUND", `Input file not found: ${absoluteInput}`);
      }
      if (!options.resize && !options.crop && !options.flip && !options.flop && Number(options.rotate) === 0) {
        formatter.error("transform", "NO_OPERATION", "No transformation specified.");
      }

      const saved = await transformImage(absoluteInput, path.resolve(options.output), {
        resize: options.resize,
        fit: options.fit,
        crop: options.crop,
        rotate: Number(options.rotate),
        flip: Boolean(options.flip),
        flop: Boolean(options.flop),
      });
      formatter.imageSaved(saved.path, saved.width, saved.height);
      formatter.success(
        "transform",
        {
          input: absoluteInput,
          output: saved.path,
          image: {
            path: saved.path,
            format: saved.format,
            size: { width: saved.width, height: saved.height },
          },
        },
        { totalMs: Date.now() - startTime },
      );
    } catch (error) {
      fail(command, "transform", error);
    }
  });

const alpha = program.command("alpha").description("Alpha channel and transparency operations");

alpha
  .command("make")
  .argument("<input>", "Input image")
  .description("Remove a background color and make it transparent")
  .option("-o, --output <file>", "Output file path")
  .option("--color <color>", "Background color to remove", "white")
  .option("--tolerance <value>", "Color matching tolerance (0-100)", "10")
  .option("--overwrite", "Overwrite the original file")
  .action(async (inputPath: string, options, command) => {
    const formatter = createFormatter(command);
    const startTime = Date.now();
    try {
      const absoluteInput = path.resolve(inputPath);
      if (!fs.existsSync(absoluteInput)) {
        formatter.error("alpha make", "FILE_NOT_FOUND", `Input file not found: ${absoluteInput}`);
      }

      const outputPath = options.output
        ? path.resolve(options.output)
        : options.overwrite
          ? absoluteInput
          : defaultTransparentOutput(absoluteInput);

      const tolerance = Number.parseInt(options.tolerance, 10);
      if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 100) {
        formatter.error("alpha make", "INVALID_TOLERANCE", "Tolerance must be between 0 and 100.");
      }

      formatter.progress(`Removing ${options.color} background...`);
      const saved = await makeTransparent(absoluteInput, outputPath, options.color, tolerance);
      formatter.imageSaved(saved.path, saved.width, saved.height);
      formatter.success(
        "alpha make",
        {
          input: absoluteInput,
          output: saved.path,
          image: {
            path: saved.path,
            format: saved.format,
            size: { width: saved.width, height: saved.height },
          },
        },
        { totalMs: Date.now() - startTime },
      );
    } catch (error) {
      fail(command, "alpha make", error);
    }
  });

alpha
  .command("inspect")
  .argument("<input>", "Input image")
  .description("Analyze alpha and transparency details")
  .action(async (inputPath: string, _options, command) => {
    const formatter = createFormatter(command);
    const startTime = Date.now();
    try {
      const absoluteInput = path.resolve(inputPath);
      if (!fs.existsSync(absoluteInput)) {
        formatter.error("alpha inspect", "FILE_NOT_FOUND", `Input file not found: ${absoluteInput}`);
      }
      const result = await inspectTransparency(absoluteInput);
      if (formatter.jsonMode) {
        formatter.success(
          "alpha inspect",
          {
            input: absoluteInput,
            results: result,
          },
          { totalMs: Date.now() - startTime },
        );
        return;
      }

      process.stdout.write(`Alpha Analysis: ${absoluteInput}
  Format:              ${result.format}
  Dimensions:          ${result.width}x${result.height}
  Has Alpha Channel:   ${result.hasAlphaChannel}
  Transparent Pixels:  ${result.transparentPixelPercent.toFixed(1)}%
  Dominant Background: ${result.dominantBackgroundColor}

  Recommendation: ${result.recommendation}
`);
    } catch (error) {
      fail(command, "alpha inspect", error);
    }
  });

program
  .command("montage")
  .argument("<images...>", "Input images")
  .description("Combine multiple images into a strip or grid")
  .requiredOption("-o, --output <file>", "Output file path")
  .option("--direction <direction>", "horizontal, vertical, or grid", "horizontal")
  .option("--gap <pixels>", "Gap between images in pixels", "0")
  .option("--columns <count>", "Number of columns for grid layout", "0")
  .option("--align <align>", "start, center, end", "center")
  .option("--background <background>", "transparent, white, black, or #RRGGBB", "transparent")
  .action(async (images: string[], options, command) => {
    const formatter = createFormatter(command);
    const startTime = Date.now();
    try {
      const inputPaths = images.map((value) => path.resolve(value));
      if (inputPaths.length < 2) {
        formatter.error("montage", "NOT_ENOUGH_IMAGES", "At least 2 images are required.");
      }
      for (const inputPath of inputPaths) {
        if (!fs.existsSync(inputPath)) {
          formatter.error("montage", "FILE_NOT_FOUND", `Input file not found: ${inputPath}`);
        }
      }

      const direction = options.direction as "horizontal" | "vertical" | "grid";
      if (!["horizontal", "vertical", "grid"].includes(direction)) {
        formatter.error("montage", "INVALID_DIRECTION", `Invalid direction: ${options.direction}`);
      }

      formatter.progress(`Combining ${inputPaths.length} images (${direction})...`);
      const saved = await combineImages(inputPaths, path.resolve(options.output), {
        direction,
        gap: Number.parseInt(options.gap, 10) || 0,
        columns: Number.parseInt(options.columns, 10) || 0,
        align: options.align as "start" | "center" | "end",
        background: options.background,
      });
      formatter.imageSaved(saved.path, saved.width, saved.height);
      formatter.success(
        "montage",
        {
          inputs: inputPaths,
          output: saved.path,
          image: {
            path: saved.path,
            format: saved.format,
            size: { width: saved.width, height: saved.height },
          },
        },
        { totalMs: Date.now() - startTime },
      );
    } catch (error) {
      fail(command, "montage", error);
    }
  });

const auth = program.command("auth").description("Authentication and API key management");

auth
  .command("set-api-key")
  .argument("[key]", "Gemini API key")
  .description("Persist an API key in the user config file")
  .action(async (key: string | undefined, _options, command) => {
    const formatter = createFormatter(command);
    try {
      const apiKey = key?.trim() || (await promptForApiKey());
      setApiKey(apiKey);
      formatter.success("auth set-api-key", {
        path: configFilePath(),
        api_key: maskApiKey(apiKey),
      });
      if (!formatter.jsonMode) {
        formatter.info(`Saved API key to ${configFilePath()}`);
      }
    } catch (error) {
      fail(command, "auth set-api-key", error);
    }
  });

auth
  .command("clear-api-key")
  .description("Remove the API key from the user config file")
  .action((_options, command) => {
    const formatter = createFormatter(command);
    try {
      clearApiKey();
      formatter.success("auth clear-api-key", { path: configFilePath() });
      if (!formatter.jsonMode) {
        formatter.info(`Cleared API key from ${configFilePath()}`);
      }
    } catch (error) {
      fail(command, "auth clear-api-key", error);
    }
  });

auth
  .command("status")
  .description("Show API key status without revealing the key")
  .action((_options, command) => {
    const formatter = createFormatter(command);
    const configData = readUserConfig();
    const apiKey = resolveApiKey((command.optsWithGlobals() as GlobalOptions).apiKey);
    formatter.success("auth status", {
      path: configFilePath(),
      configured: Boolean(apiKey),
      api_key: maskApiKey(configData.apiKey),
      env_present: Boolean(process.env.GEMINI_API_KEY || process.env.NANOBANANA_API_KEY || process.env.GOOGLE_API_KEY),
    });
    if (!formatter.jsonMode) {
      process.stdout.write(`Config path: ${configFilePath()}
Configured:   ${Boolean(apiKey)}
Stored key:   ${maskApiKey(configData.apiKey)}
Env key:      ${Boolean(process.env.GEMINI_API_KEY || process.env.NANOBANANA_API_KEY || process.env.GOOGLE_API_KEY)}
`);
    }
  });

const config = program.command("config").description("Inspect persistent nanobanana configuration");

config
  .command("path")
  .description("Print the user config file path")
  .action((_options, command) => {
    const formatter = createFormatter(command);
    formatter.info(configFilePath());
    if (formatter.jsonMode) {
      formatter.success("config path", { path: configFilePath() });
    }
  });

config
  .command("show")
  .description("Show config status without revealing the API key")
  .action((_options, command) => {
    const formatter = createFormatter(command);
    const configData = readUserConfig();
    formatter.success("config show", {
      path: configFilePath(),
      exists: fs.existsSync(configFilePath()),
      model: configData.model || resolveDefaultModel(),
      output_dir: configData.outputDir || null,
    });
    if (!formatter.jsonMode) {
      process.stdout.write(`Config path: ${configFilePath()}
Exists:      ${fs.existsSync(configFilePath())}
Model:       ${configData.model || resolveDefaultModel()}
Output dir:  ${configData.outputDir || "(not set)"}
`);
    }
  });

program
  .command("docs")
  .description("Print the full command manual")
  .action((_options, command) => {
    const formatter = createFormatter(command);
    if (formatter.jsonMode) {
      formatter.success("docs", {
        help_command: "nanobanana help",
        manual_command: "nanobanana docs",
        default_model: "banana2",
        api_key_required: true,
        commands: [
          "generate",
          "edit",
          "icon",
          "texture",
          "transform",
          "alpha make",
          "alpha inspect",
          "montage",
          "auth",
          "config",
          "docs",
          "version",
          "help",
        ],
      });
      return;
    }
    process.stdout.write(docsText);
  });

program
  .command("version")
  .description("Print version and build information")
  .action(async (_options, command) => {
    const formatter = createFormatter(command);
    const version = await packageVersion();
    formatter.success("version", {
      version,
      node: process.version,
      platform: `${process.platform}/${process.arch}`,
    });
    if (!formatter.jsonMode) {
      process.stdout.write(`nanobanana ${version}
node ${process.version}
platform ${process.platform}/${process.arch}
`);
    }
  });

const removedCommandError = removedCommandErrorForArgv(process.argv);
if (removedCommandError) {
  process.stderr.write(`${removedCommandError}\n`);
  process.exit(1);
}

program.parseAsync(process.argv).catch((error) => {
  if (!(error instanceof CLIError)) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
  }
  process.exit(1);
});

function addGeminiCommand(command: Command, config: GeminiActionConfig): void {
  command
    .option("-p, --prompt-file <file>", "Read prompt from file")
    .option("-c, --count <number>", "Number of images to generate", "1")
    .option("--aspect-ratio <ratio>", "Aspect ratio", "1:1")
    .option("--image-size <size>", "Image size: 512, 1K, 2K, 4K")
    .option("--no-overwrite", "Fail if output file exists")
    .option("--thinking-level <level>", "Thinking level: minimal, high")
    .option("--include-thoughts", "Include thought parts in the response")
    .option("--thoughts-dir <dir>", "Directory for saving thought images")
    .option("--ground-web", "Enable grounding with Google Search")
    .option("--ground-image", "Enable Google Image Search grounding")
    .requiredOption("-o, --output <file>", "Output file path");

  if (config.allowInputs) {
    command
      .option("-i, --input <file>", "Input/reference image", collectValues, [])
      .option("--history-in <file>", "Resume a scripted image conversation from a JSON history file")
      .option("--history-out <file>", "Write updated conversation history to a JSON file");
  }

  command.action(async (promptParts: string[], options, commanderCommand) => {
    await runGeminiAction(promptParts, options, commanderCommand, config);
  });
}

async function runGeminiAction(
  promptParts: string[],
  options: Record<string, any>,
  command: Command,
  config: GeminiActionConfig,
): Promise<void> {
  const formatter = createFormatter(command);
  const startTime = Date.now();

  try {
    const prompt = await getPrompt(promptParts, options.promptFile);
    if (!prompt.trim()) {
      formatter.error(config.commandName, "EMPTY_PROMPT", "Prompt cannot be empty.");
    }

    const inputs: string[] = (options.input ?? []).map((value: string) => path.resolve(value));
    if (!config.allowInputs && inputs.length > 0) {
      formatter.error(
        config.commandName,
        "UNSUPPORTED_INPUTS",
        "Use `nanobanana edit` when you want to provide input images.",
      );
    }
    if (config.requireInputs && inputs.length === 0) {
      formatter.error(
        config.commandName,
        "MISSING_INPUTS",
        "Edit requires at least one --input image.",
        "Use `nanobanana generate` for prompt-only image creation.",
      );
    }

    const apiKey = requireApiKey(command, formatter, config.commandName);
    const modelName = resolvedModelName(command);
    const resolvedModel = resolveModel(modelName);
    const outputPath = path.resolve(options.output);
    const count = Number.parseInt(options.count, 10);

    if (!Number.isFinite(count) || count < 1 || count > 10) {
      formatter.error(config.commandName, "INVALID_COUNT", "Count must be between 1 and 10.");
    }
    if (!isValidAspectRatio(options.aspectRatio)) {
      formatter.error(
        config.commandName,
        "INVALID_ASPECT_RATIO",
        `Invalid aspect ratio: ${options.aspectRatio}`,
        `Valid ratios: ${listAllAspectRatios().join(", ")}`,
      );
    }
    if (!isValidImageSize(options.imageSize || "")) {
      formatter.error(config.commandName, "INVALID_IMAGE_SIZE", `Invalid image size: ${options.imageSize}`);
    }
    if (options.noOverwrite && fs.existsSync(outputPath)) {
      formatter.error(config.commandName, "FILE_EXISTS", `Output file already exists: ${outputPath}`);
    }
    if (!config.allowHistory && (options.historyIn || options.historyOut)) {
      formatter.error(
        config.commandName,
        "UNSUPPORTED_HISTORY",
        "History files are only supported on `nanobanana edit`.",
      );
    }
    if ((options.historyIn || options.historyOut) && count !== 1) {
      formatter.error(config.commandName, "INVALID_HISTORY_USAGE", "History files require --count 1.");
    }
    for (const inputPath of inputs) {
      if (!fs.existsSync(inputPath)) {
        formatter.error(config.commandName, "FILE_NOT_FOUND", `Input file not found: ${inputPath}`);
      }
    }

    const history = options.historyIn ? loadHistory(path.resolve(options.historyIn)) : undefined;

    const client = new GeminiClient(apiKey, modelName);
    formatter.progress(`${config.commandName === "generate" ? "Generating" : "Editing"} image with ${client.model.spec.id}...`);
    const result = await client.generate({
      model: modelName,
      prompt,
      count,
      aspectRatio: options.aspectRatio,
      imageSize: options.imageSize,
      inputPaths: inputs,
      groundWeb: Boolean(options.groundWeb),
      groundImage: Boolean(options.groundImage),
      includeThoughts: Boolean(options.includeThoughts),
      thinkingLevel: options.thinkingLevel,
      history,
    });

    const savedImages: ImageResultOutput[] = [];
    for (let index = 0; index < result.images.length; index += 1) {
      const savePath = result.images.length > 1
        ? numberedOutputPath(outputPath, index + 1)
        : outputPath;
      const saved = await saveGeneratedBuffer(result.images[index].data, savePath);
      formatter.imageSaved(saved.path, saved.width, saved.height);
      savedImages.push({
        path: saved.path,
        format: saved.format,
        size: { width: saved.width, height: saved.height },
      });
    }

    const savedThoughts: ImageResultOutput[] = [];
    if (options.includeThoughts && options.thoughtsDir) {
      fs.mkdirSync(path.resolve(options.thoughtsDir), { recursive: true });
      for (let index = 0; index < result.thoughts.length; index += 1) {
        const thought = result.thoughts[index];
        const savePath = path.join(
          path.resolve(options.thoughtsDir),
          `thought_${String(index + 1).padStart(2, "0")}${extensionForMime(thought.mimeType)}`,
        );
        const saved = await saveGeneratedBuffer(thought.data, savePath);
        formatter.imageSaved(saved.path, saved.width, saved.height);
        savedThoughts.push({
          path: saved.path,
          format: saved.format,
          size: { width: saved.width, height: saved.height },
        });
      }
    }

    if (options.historyOut && result.history) {
      saveHistory(path.resolve(options.historyOut), result.history);
      formatter.info(`Saved history: ${path.resolve(options.historyOut)}`);
    }

    for (const part of result.texts) {
      if (!part.thought && part.text.trim()) {
        formatter.info(part.text.trim());
      }
    }

    if (result.grounding?.groundingChunks?.length) {
      formatter.info("Grounding sources:");
      for (const chunk of result.grounding.groundingChunks) {
        if (chunk.web?.uri) {
          formatter.info(`  ${chunk.web.uri}`);
        }
        if (chunk.image?.sourceUri) {
          formatter.info(`  ${chunk.image.sourceUri}`);
        }
      }
    }

    formatter.success(
      config.commandName,
      {
        prompt,
        model: result.model,
        input_images: inputs,
        aspect_ratio: options.aspectRatio,
        image_size: defaultImageSize(resolvedModel.spec, options.imageSize),
        images: savedImages,
        thought_images: savedThoughts,
        parts: result.texts,
        grounding_metadata: result.grounding,
        history_file: options.historyOut ? path.resolve(options.historyOut) : undefined,
      },
      { totalMs: Date.now() - startTime },
    );
  } catch (error) {
    fail(command, config.commandName, error);
  }
}

function removedCommandErrorForArgv(argv: string[]): string | null {
  const first = argv[2];
  if (!first) {
    return null;
  }

  if (removedCommandGuidance.has(first)) {
    return `error: command '${first}' has been removed. ${removedCommandGuidance.get(first)}`;
  }

  if (first === "help") {
    const topic = argv[3];
    if (topic && removedCommandGuidance.has(topic)) {
      return `error: command '${topic}' has been removed. ${removedCommandGuidance.get(topic)}`;
    }
  }

  if (first === "config") {
    const second = argv[3];
    if (second === "set-api-key" || second === "clear-api-key" || second === "status") {
      return `error: auth subcommand 'config ${second}' has been removed. Use \`nanobanana auth ${second}\`.`;
    }
  }

  return null;
}

function createFormatter(command: Command): Formatter {
  const options = command.optsWithGlobals() as GlobalOptions;
  return new Formatter({
    json: Boolean(options.json),
    quiet: Boolean(options.quiet),
    verbose: Boolean(options.verbose),
    noColor: options.color === false,
  });
}

function resolvedModelName(command: Command): string {
  const options = command.optsWithGlobals() as GlobalOptions;
  return resolveDefaultModel(options.model);
}

function requireApiKey(command: Command, formatter: Formatter, commandName: string): string {
  const options = command.optsWithGlobals() as GlobalOptions;
  const apiKey = resolveApiKey(options.apiKey);
  if (!apiKey) {
    formatter.error(
      commandName,
      "MISSING_API_KEY",
      "No API key provided.",
      "Run `nanobanana auth set-api-key`, set GEMINI_API_KEY, or pass --api-key.",
    );
  }
  return apiKey;
}

function fail(command: Command, commandName: string, error: unknown): never {
  if (error instanceof CLIError) {
    throw error;
  }
  const formatter = createFormatter(command);
  const message = error instanceof Error ? error.message : String(error);
  formatter.error(commandName, "FAILED", message);
  throw new CLIError(message);
}

function collectValues(value: string, previous: string[]): string[] {
  previous.push(value);
  return previous;
}

async function getPrompt(promptParts: string[], promptFile?: string): Promise<string> {
  if (promptFile?.trim()) {
    return fs.promises.readFile(path.resolve(promptFile), "utf8");
  }
  if (promptParts.length === 1 && promptParts[0] === "-") {
    return readStdin();
  }
  if (promptParts.length > 0) {
    return promptParts.join(" ");
  }
  if (!process.stdin.isTTY) {
    return readStdin();
  }
  throw new Error("No prompt provided.");
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function numberedOutputPath(outputPath: string, index: number): string {
  const parsed = path.parse(outputPath);
  return path.join(parsed.dir, `${parsed.name}_${index}${parsed.ext}`);
}

function extensionForMime(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return ".jpg";
    case "image/webp":
      return ".webp";
    case "image/png":
    default:
      return ".png";
  }
}

function buildIconPrompt(basePrompt: string, style: string, background: string): string {
  const styleMap: Record<string, string> = {
    modern: "modern, clean, contemporary design",
    flat: "flat design, solid colors, simple shapes",
    minimal: "minimalist, clean lines, limited colors",
    detailed: "detailed, polished, refined icon design",
  };
  const bg = background === "transparent" ? "transparent background" : `${background} background`;
  return `Create a square icon of ${basePrompt}. Use ${styleMap[style] || styleMap.modern}. Keep it centered with ${bg}. High contrast and app-icon friendly.`;
}

function buildPatternPrompt(basePrompt: string, patternType: string, style: string): string {
  const styleSuffix = style ? ` in a ${style} style` : "";
  return `Create a ${patternType}, seamless, tileable pattern of ${basePrompt}${styleSuffix}. The pattern should repeat cleanly without visible seams.`;
}

function resolveIconOutputDir(output: string): string {
  const resolved = path.resolve(output);
  if (output.includes("{size}")) {
    return path.dirname(resolved);
  }
  if (output.endsWith(path.sep) || !path.extname(output)) {
    return resolved;
  }
  return path.dirname(resolved);
}

function resolveIconOutputPath(output: string, size: number): string {
  const resolved = path.resolve(output);
  if (output.includes("{size}")) {
    return resolved.replace("{size}", String(size));
  }
  if (output.endsWith(path.sep) || !path.extname(output)) {
    return path.join(resolved, `icon_${size}.png`);
  }
  const parsed = path.parse(resolved);
  return path.join(parsed.dir, `${parsed.name}_${size}${parsed.ext || ".png"}`);
}

function parseIntegerList(input: string): number[] {
  return input
    .split(",")
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isFinite(value));
}

function parseSize(input: string): [number, number] {
  const match = input.trim().match(/^(\d+)x(\d+)$/i);
  if (!match) {
    throw new Error(`Invalid size format: ${input}`);
  }
  return [Number.parseInt(match[1], 10), Number.parseInt(match[2], 10)];
}

function defaultTransparentOutput(inputPath: string): string {
  const parsed = path.parse(inputPath);
  return path.join(parsed.dir, `${parsed.name}_transparent.png`);
}

function tempFile(name: string): string {
  return path.join(os.tmpdir(), `nanobanana-${Date.now()}-${name}`);
}

async function promptForApiKey(): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question("Gemini API key: ", (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function packageVersion(): Promise<string> {
  const currentFile = fileURLToPath(import.meta.url);
  const packageJsonPath = path.resolve(path.dirname(currentFile), "..", "package.json");
  const raw = await fs.promises.readFile(packageJsonPath, "utf8");
  const parsed = JSON.parse(raw) as { version?: string };
  return parsed.version || "0.0.0";
}
