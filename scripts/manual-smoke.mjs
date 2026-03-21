#!/usr/bin/env node

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import sharp from "sharp";

const currentFile = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(currentFile), "..");
const cliPath = path.join(projectRoot, "dist", "cli.js");

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  printHelp();
  process.exit(0);
}

const timestamp = new Date().toISOString().replace(/[:]/g, "-").replace(/\..+$/, "");
const outputRoot = path.resolve(projectRoot, args.outputRoot);
const runDir = path.join(outputRoot, timestamp);
const fixturesDir = path.join(runDir, "fixtures");
const outputsDir = path.join(runDir, "outputs");
const logsDir = path.join(runDir, "logs");
const historyDir = path.join(runDir, "history");

await ensureDir(fixturesDir);
await ensureDir(outputsDir);
await ensureDir(logsDir);
await ensureDir(historyDir);

await fsp.writeFile(path.join(outputRoot, "LATEST.txt"), `${timestamp}\n${runDir}\n`);

const { resolveApiKey } = await import(pathToFileURL(path.join(projectRoot, "dist", "config.js")).href);

const artifacts = [];
const steps = [];

const fixturePaths = await createFixtures(fixturesDir);

await runLoggedStep({
  id: "00_auth_status",
  description: "Record auth/config status",
  args: ["auth", "status"],
  logsDir,
  steps,
});

if (!args.localOnly) {
  const apiKey = resolveApiKey();
  if (!apiKey) {
    throw new Error(
      "No API key found. Run `nanobanana auth set-api-key` or rerun with `--local-only` for the local-only smoke pass.",
    );
  }

  const generatedHero = path.join(outputsDir, "01_generate_banana_mug.png");
  await runLoggedStep({
    id: "01_generate",
    description: "Prompt-only Gemini generation",
    args: [
      "--model",
      args.model,
      "generate",
      "A studio product photo of a cheerful ceramic banana mug on a soft peach background, centered composition, realistic lighting, no text.",
      "-o",
      generatedHero,
    ],
    logsDir,
    steps,
  });
  artifacts.push({
    label: "01 Generate",
    path: generatedHero,
    note: "Prompt-only generation result",
  });

  const infographicHistory = path.join(historyDir, "banana-ripeness.history.json");
  const infographicEnglish = path.join(outputsDir, "02_edit_ripeness_poster.png");
  await runLoggedStep({
    id: "02_edit_infographic",
    description: "Single-image edit into a classroom poster",
    args: [
      "--model",
      args.model,
      "edit",
      "Turn this blank poster into a bright infographic about banana ripeness with 3 labeled stages: Green, Yellow, Speckled. Use clean illustrations, large headings, and classroom-poster layout.",
      "-i",
      fixturePaths.posterTemplate,
      "--aspect-ratio",
      "2:3",
      "--history-out",
      infographicHistory,
      "-o",
      infographicEnglish,
    ],
    logsDir,
    steps,
  });
  artifacts.push({
    label: "02 Edit",
    path: infographicEnglish,
    note: "Poster generated from a local template image",
  });

  const infographicSpanish = path.join(outputsDir, "03_edit_ripeness_poster_es.png");
  await runLoggedStep({
    id: "03_edit_history",
    description: "Second-turn edit using saved history",
    args: [
      "--model",
      args.model,
      "edit",
      "Translate all poster text to Spanish. Keep layout, colors, and illustrations unchanged.",
      "-i",
      infographicEnglish,
      "--aspect-ratio",
      "2:3",
      "--history-in",
      infographicHistory,
      "--history-out",
      infographicHistory,
      "-o",
      infographicSpanish,
    ],
    logsDir,
    steps,
  });
  artifacts.push({
    label: "03 Edit History",
    path: infographicSpanish,
    note: "Second turn that reuses the saved conversation history",
  });

  const textureOutput = path.join(outputsDir, "04_texture_hex.png");
  await runLoggedStep({
    id: "04_texture",
    description: "Texture generation",
    args: [
      "--model",
      args.model,
      "texture",
      "hexagon grid in warm yellow with subtle shadows",
      "-o",
      textureOutput,
      "--size",
      "768x768",
      "--style",
      "geometric",
      "--type",
      "texture",
    ],
    logsDir,
    steps,
  });
  artifacts.push({
    label: "04 Texture",
    path: textureOutput,
    note: "Repeatable texture output",
  });

  const iconDir = path.join(outputsDir, "05_icons");
  await runLoggedStep({
    id: "05_icon",
    description: "Multi-size icon generation",
    args: [
      "--model",
      args.model,
      "icon",
      "banana mascot badge",
      "-o",
      iconDir,
      "--sizes",
      "64,128,256",
      "--style",
      "flat",
      "--background",
      "white",
    ],
    logsDir,
    steps,
  });
  artifacts.push({
    label: "05 Icons",
    path: iconDir,
    note: "Generated icon set directory",
  });

  if (args.withGrounding) {
    const groundedOutput = path.join(outputsDir, "06_grounded_weather.png");
    await runLoggedStep({
      id: "06_grounded_generate",
      description: "Grounded web-search generation",
      args: [
        "--model",
        args.model,
        "generate",
        "Create a clean weather poster for New York City today with a minimal, data-driven layout and a wearable outfit suggestion.",
        "--ground-web",
        "-o",
        groundedOutput,
      ],
      logsDir,
      steps,
    });
    artifacts.push({
      label: "06 Grounded Generate",
      path: groundedOutput,
      note: "Grounded image generation with web search",
    });
  }
}

const transformInput = artifacts.find((artifact) => artifact.label === "01 Generate")?.path || fixturePaths.stickerCard;
const transformedOutput = path.join(outputsDir, "10_transform_rotated.png");
await runLoggedStep({
  id: "10_transform",
  description: "Local transform pass",
  args: [
    "transform",
    transformInput,
    "-o",
    transformedOutput,
    "--resize",
    "512x512",
    "--rotate",
    "8",
  ],
  logsDir,
  steps,
});
artifacts.push({
  label: "10 Transform",
  path: transformedOutput,
  note: "Local resize and rotate pass",
});

const alphaOutput = path.join(outputsDir, "11_alpha_sticker.png");
await runLoggedStep({
  id: "11_alpha_make",
  description: "Alpha cleanup",
  args: [
    "alpha",
    "make",
    fixturePaths.stickerCard,
    "-o",
    alphaOutput,
    "--color",
    "white",
    "--tolerance",
    "10",
  ],
  logsDir,
  steps,
});
artifacts.push({
  label: "11 Alpha Make",
  path: alphaOutput,
  note: "White background removed from the synthetic sticker card",
});

await runLoggedStep({
  id: "12_alpha_inspect",
  description: "Alpha inspection",
  args: ["alpha", "inspect", alphaOutput],
  logsDir,
  steps,
});

const montageInputs = [
  artifacts.find((artifact) => artifact.label === "01 Generate")?.path,
  artifacts.find((artifact) => artifact.label === "02 Edit")?.path,
  artifacts.find((artifact) => artifact.label === "04 Texture")?.path,
  alphaOutput,
  transformedOutput,
].filter(Boolean);

if (montageInputs.length >= 2) {
  const montageOutput = path.join(outputsDir, "13_montage_overview.png");
  await runLoggedStep({
    id: "13_montage",
    description: "Montage overview sheet",
    args: [
      "montage",
      ...montageInputs,
      "-o",
      montageOutput,
      "--direction",
      "grid",
      "--columns",
      "2",
      "--gap",
      "24",
      "--background",
      "white",
    ],
    logsDir,
    steps,
  });
  artifacts.push({
    label: "13 Montage",
    path: montageOutput,
    note: "Combined overview of generated and local-tool outputs",
  });
}

const reportPath = path.join(runDir, "MANUAL-SMOKE.md");
await fsp.writeFile(reportPath, buildReport({
  timestamp,
  runDir,
  args,
  fixturePaths,
  steps,
  artifacts,
}));

process.stdout.write(`Manual smoke run complete.
Run directory: ${runDir}
Report: ${reportPath}
`);

function parseArgs(argv) {
  const options = {
    help: false,
    localOnly: false,
    withGrounding: false,
    model: "banana2",
    outputRoot: "tmp/manual-smoke",
  };

  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--help" || value === "-h") {
      options.help = true;
    } else if (value === "--local-only") {
      options.localOnly = true;
    } else if (value === "--with-grounding") {
      options.withGrounding = true;
    } else if (value === "--model") {
      index += 1;
      options.model = argv[index] || options.model;
    } else if (value === "--output-root") {
      index += 1;
      options.outputRoot = argv[index] || options.outputRoot;
    } else {
      throw new Error(`Unknown argument: ${value}`);
    }
  }

  return options;
}

function printHelp() {
  process.stdout.write(`Manual Nanobanana smoke runner

Usage:
  npm run smoke:manual -- [options]

Options:
  --local-only            Skip Gemini-backed commands and only run local image tools
  --with-grounding        Add a grounded web-search generation step
  --model <model>         Model alias for Gemini-backed steps (default: banana2)
  --output-root <dir>     Artifact root directory (default: tmp/manual-smoke)
  -h, --help              Show this help text

Examples:
  npm run smoke:manual -- --local-only
  npm run smoke:manual
  npm run smoke:manual -- --model pro --with-grounding
`);
}

async function ensureDir(dirPath) {
  await fsp.mkdir(dirPath, { recursive: true });
}

async function createFixtures(fixturesRoot) {
  const posterTemplate = path.join(fixturesRoot, "poster-template.png");
  const stickerCard = path.join(fixturesRoot, "sticker-card.png");

  const posterSvg = `
    <svg width="768" height="1152" viewBox="0 0 768 1152" xmlns="http://www.w3.org/2000/svg">
      <rect width="768" height="1152" fill="#fbf6ea"/>
      <rect x="52" y="44" width="664" height="160" rx="24" fill="#f3e6bf" stroke="#d7bd78" stroke-width="6"/>
      <rect x="72" y="250" width="624" height="320" rx="28" fill="#fffdf8" stroke="#e4d7b6" stroke-width="4"/>
      <rect x="72" y="610" width="624" height="230" rx="28" fill="#fffdf8" stroke="#e4d7b6" stroke-width="4"/>
      <rect x="72" y="870" width="624" height="200" rx="28" fill="#fffdf8" stroke="#e4d7b6" stroke-width="4"/>
      <text x="384" y="128" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="48" font-weight="700" fill="#7a6222">Poster Template</text>
      <text x="384" y="178" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="#8a7a4a">Blank layout for manual edit smoke tests</text>
      <text x="384" y="420" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="34" fill="#ccb97f">Main illustration / title zone</text>
      <text x="384" y="732" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="#ccb97f">Supporting facts or labeled callouts</text>
      <text x="384" y="982" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="28" fill="#ccb97f">Footer / legend area</text>
    </svg>
  `;

  const stickerSvg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="512" fill="#ffffff"/>
      <circle cx="256" cy="256" r="182" fill="#f3f7ff"/>
      <ellipse cx="250" cy="292" rx="126" ry="72" fill="#f6cf4e" stroke="#bc8b15" stroke-width="10"/>
      <path d="M173 240c8-70 55-122 114-122 20 0 38 7 54 19-16 5-27 14-35 26 13-6 30-10 46-10 10 0 20 2 28 6-22 13-39 33-46 57 13-3 26-4 39-2-19 25-48 41-88 48-46 5-84-4-112-22z" fill="#ffd95b" stroke="#bc8b15" stroke-width="10" stroke-linejoin="round"/>
      <circle cx="228" cy="274" r="8" fill="#5d4309"/>
      <circle cx="286" cy="274" r="8" fill="#5d4309"/>
      <path d="M226 318c18 20 42 20 60 0" fill="none" stroke="#5d4309" stroke-width="8" stroke-linecap="round"/>
      <text x="256" y="420" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="38" font-weight="700" fill="#6f5b1d">Banana Club</text>
    </svg>
  `;

  await sharp(Buffer.from(posterSvg)).png().toFile(posterTemplate);
  await sharp(Buffer.from(stickerSvg)).png().toFile(stickerCard);

  return {
    posterTemplate,
    stickerCard,
  };
}

async function runLoggedStep({ id, description, args, logsDir, steps }) {
  process.stdout.write(`\n[manual-smoke] ${id}: ${description}\n`);
  process.stdout.write(`node dist/cli.js --no-color ${args.join(" ")}\n`);

  const result = await runCli(args);
  const stdoutPath = path.join(logsDir, `${id}.stdout.log`);
  const stderrPath = path.join(logsDir, `${id}.stderr.log`);
  await fsp.writeFile(stdoutPath, result.stdout);
  await fsp.writeFile(stderrPath, result.stderr);

  if (result.exitCode !== 0) {
    throw new Error(
      `Step ${id} failed with exit code ${result.exitCode}. See ${stdoutPath} and ${stderrPath}.`,
    );
  }

  steps.push({
    id,
    description,
    command: `node dist/cli.js --no-color ${args.join(" ")}`,
    stdoutPath,
    stderrPath,
  });
}

async function runCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, "--no-color", ...args], {
      cwd: projectRoot,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({
        exitCode: exitCode ?? 1,
        stdout,
        stderr,
      });
    });
  });
}

function buildReport({ timestamp, runDir, args, fixturePaths, steps, artifacts }) {
  const lines = [
    "# Manual Smoke Report",
    "",
    `- Timestamp: \`${timestamp}\``,
    `- Run directory: \`${runDir}\``,
    `- Mode: \`${args.localOnly ? "local-only" : "full"}\``,
    `- Model: \`${args.model}\``,
    `- Grounding step: \`${args.withGrounding ? "enabled" : "disabled"}\``,
    "",
    args.localOnly
      ? "Gemini-backed steps were skipped for this run. Only local image-tool coverage was exercised."
      : "Gemini-backed and local image-tool steps were both exercised in this run.",
    "",
    "## Fixtures",
    "",
    `- Poster template: \`${fixturePaths.posterTemplate}\``,
    `- Sticker card: \`${fixturePaths.stickerCard}\``,
    "",
    "## Steps",
    "",
  ];

  for (const step of steps) {
    lines.push(`- \`${step.id}\`: ${step.description}`);
    lines.push(`  Command: \`${step.command}\``);
    lines.push(`  Stdout: \`${step.stdoutPath}\``);
    lines.push(`  Stderr: \`${step.stderrPath}\``);
  }

  lines.push("", "## Artifacts", "");
  for (const artifact of artifacts) {
    lines.push(`- ${artifact.label}: \`${artifact.path}\``);
    lines.push(`  ${artifact.note}`);
  }

  lines.push("", "## Inspection Checklist", "");
  if (!args.localOnly) {
    lines.push("- Verify the generated hero image looks coherent and centered.");
    lines.push("- Verify the infographic edit produced a structured poster layout.");
    lines.push("- Verify the second history-based edit preserves layout while changing language.");
    lines.push("- Verify texture output tiles cleanly without obvious seams.");
    lines.push("- Verify icon outputs exist at all requested sizes.");
    if (args.withGrounding) {
      lines.push("- Verify the grounded weather image reflects current information and has sensible composition.");
    }
  }
  lines.push("- Verify alpha cleanup removes the white background without destroying the banana shape.");
  lines.push("- Verify the transformed image preserves the subject after resizing/rotation.");
  lines.push("- Verify the montage contains the expected mix of outputs.");

  return `${lines.join("\n")}\n`;
}
