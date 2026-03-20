import fs from "node:fs";
import path from "node:path";

import sharp, { type FitEnum } from "sharp";

export interface SavedImageInfo {
  path: string;
  format: string;
  width: number;
  height: number;
}

export interface TransformOptions {
  resize?: string;
  fit?: string;
  crop?: string;
  rotate?: number;
  flip?: boolean;
  flop?: boolean;
}

export interface TransparencyInspection {
  format: string;
  width: number;
  height: number;
  hasAlphaChannel: boolean;
  transparentPixelPercent: number;
  dominantBackgroundColor: string;
  recommendation: string;
}

export interface CombineOptions {
  direction: "horizontal" | "vertical" | "grid";
  gap: number;
  columns: number;
  align: "start" | "center" | "end";
  background: string;
}

function ensureOutputDir(filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function inferFormat(filePath: string, fallback = "png"): keyof sharp.FormatEnum {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".jpg":
    case ".jpeg":
      return "jpeg";
    case ".webp":
      return "webp";
    case ".gif":
      return "gif";
    case ".png":
      return "png";
    default:
      return fallback as keyof sharp.FormatEnum;
  }
}

function outputImage(builder: sharp.Sharp, outputPath: string): sharp.Sharp {
  const format = inferFormat(outputPath);
  if (format === "jpeg") {
    return builder.jpeg({ quality: 95 });
  }
  if (format === "webp") {
    return builder.webp({ quality: 95 });
  }
  if (format === "gif") {
    return builder.gif();
  }
  return builder.png();
}

function parseResize(input: string, sourceWidth: number, sourceHeight: number): {
  width?: number;
  height?: number;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return {};
  }
  if (trimmed.endsWith("%")) {
    const percent = Number.parseFloat(trimmed.slice(0, -1));
    if (!Number.isFinite(percent) || percent <= 0) {
      throw new Error(`Invalid resize percentage: ${input}`);
    }
    return {
      width: Math.max(1, Math.round((sourceWidth * percent) / 100)),
      height: Math.max(1, Math.round((sourceHeight * percent) / 100)),
    };
  }

  const match = trimmed.match(/^(\d+)x(\d+)$/i);
  if (!match) {
    throw new Error(`Invalid resize value: ${input}`);
  }
  return {
    width: Number.parseInt(match[1], 10),
    height: Number.parseInt(match[2], 10),
  };
}

function parseCrop(input: string): { left: number; top: number; width: number; height: number } {
  const parts = input.split(",").map((part) => Number.parseInt(part.trim(), 10));
  if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error(`Invalid crop value: ${input}`);
  }
  return {
    left: parts[0],
    top: parts[1],
    width: parts[2],
    height: parts[3],
  };
}

function hexToRgba(input: string): { r: number; g: number; b: number; alpha: number } {
  const normalized = input.trim().toLowerCase();
  if (normalized === "transparent") {
    return { r: 0, g: 0, b: 0, alpha: 0 };
  }
  if (normalized === "white") {
    return { r: 255, g: 255, b: 255, alpha: 1 };
  }
  if (normalized === "black") {
    return { r: 0, g: 0, b: 0, alpha: 1 };
  }
  const value = normalized.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(value)) {
    throw new Error(`Invalid color value: ${input}`);
  }
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
    alpha: 1,
  };
}

export async function dimensionsFromBuffer(buffer: Buffer): Promise<{ width: number; height: number }> {
  const metadata = await sharp(buffer).metadata();
  return {
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
  };
}

export async function saveGeneratedBuffer(buffer: Buffer, outputPath: string): Promise<SavedImageInfo> {
  ensureOutputDir(outputPath);
  const { width, height } = await dimensionsFromBuffer(buffer);
  await fs.promises.writeFile(outputPath, buffer);
  return {
    path: outputPath,
    format: inferFormat(outputPath, "png"),
    width,
    height,
  };
}

export async function resizeImage(inputPath: string, outputPath: string, width: number, height: number): Promise<SavedImageInfo> {
  ensureOutputDir(outputPath);
  await sharp(inputPath).resize(width, height, { fit: "cover" }).png().toFile(outputPath);
  return {
    path: outputPath,
    format: "png",
    width,
    height,
  };
}

export async function transformImage(
  inputPath: string,
  outputPath: string,
  options: TransformOptions,
): Promise<SavedImageInfo> {
  ensureOutputDir(outputPath);
  let image = sharp(inputPath, { animated: true });
  const metadata = await image.metadata();
  const sourceWidth = metadata.width ?? 0;
  const sourceHeight = metadata.height ?? 0;

  if (options.crop?.trim()) {
    image = image.extract(parseCrop(options.crop));
  }

  if (options.resize?.trim()) {
    const { width, height } = parseResize(options.resize, sourceWidth, sourceHeight);
    image = image.resize(width, height, {
      fit: (options.fit || "inside") as keyof FitEnum,
    });
  }

  if (options.rotate) {
    image = image.rotate(options.rotate);
  }
  if (options.flip) {
    image = image.flip();
  }
  if (options.flop) {
    image = image.flop();
  }

  await outputImage(image, outputPath).toFile(outputPath);
  const finalMetadata = await sharp(outputPath).metadata();
  return {
    path: outputPath,
    format: (finalMetadata.format || inferFormat(outputPath)) as string,
    width: finalMetadata.width ?? 0,
    height: finalMetadata.height ?? 0,
  };
}

export async function makeTransparent(
  inputPath: string,
  outputPath: string,
  color: string,
  tolerancePercent: number,
): Promise<SavedImageInfo> {
  ensureOutputDir(outputPath);
  const { data, info } = await sharp(inputPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const target = hexToRgba(color);
  const maxDistance = Math.sqrt(3 * 255 * 255);
  const threshold = (Math.max(0, Math.min(100, tolerancePercent)) / 100) * maxDistance;

  for (let index = 0; index < data.length; index += info.channels) {
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    const distance = Math.sqrt(
      Math.pow(r - target.r, 2) + Math.pow(g - target.g, 2) + Math.pow(b - target.b, 2),
    );
    if (distance <= threshold) {
      data[index + 3] = 0;
    }
  }

  await sharp(data, {
    raw: {
      width: info.width,
      height: info.height,
      channels: info.channels,
    },
  })
    .png()
    .toFile(outputPath);

  return {
    path: outputPath,
    format: "png",
    width: info.width,
    height: info.height,
  };
}

export async function inspectTransparency(inputPath: string): Promise<TransparencyInspection> {
  const image = sharp(inputPath).ensureAlpha();
  const metadata = await image.metadata();
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });

  let transparentPixels = 0;
  const edgeSamples: Array<[number, number, number]> = [];

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      const alpha = data[offset + 3];
      if (alpha < 255) {
        transparentPixels += 1;
      }
      if (x === 0 || y === 0 || x === info.width - 1 || y === info.height - 1) {
        edgeSamples.push([data[offset], data[offset + 1], data[offset + 2]]);
      }
    }
  }

  const average = edgeSamples.reduce(
    (acc, value) => [acc[0] + value[0], acc[1] + value[1], acc[2] + value[2]],
    [0, 0, 0],
  );
  const sampleCount = Math.max(edgeSamples.length, 1);
  const dominantColor = `#${Math.round(average[0] / sampleCount)
    .toString(16)
    .padStart(2, "0")}${Math.round(average[1] / sampleCount)
    .toString(16)
    .padStart(2, "0")}${Math.round(average[2] / sampleCount)
    .toString(16)
    .padStart(2, "0")}`.toUpperCase();

  const transparentPixelPercent = (transparentPixels / (info.width * info.height)) * 100;
  let recommendation = "Image already has transparency.";
  if (transparentPixelPercent === 0) {
    recommendation = `No transparent pixels detected. Try "nanobanana transparent make" with ${dominantColor}.`;
  }

  return {
    format: metadata.format || inferFormat(inputPath),
    width: info.width,
    height: info.height,
    hasAlphaChannel: Boolean(metadata.hasAlpha),
    transparentPixelPercent: Number(transparentPixelPercent.toFixed(1)),
    dominantBackgroundColor: dominantColor,
    recommendation,
  };
}

export async function combineImages(
  inputPaths: string[],
  outputPath: string,
  options: CombineOptions,
): Promise<SavedImageInfo> {
  ensureOutputDir(outputPath);
  const images = await Promise.all(
    inputPaths.map(async (inputPath) => {
      const instance = sharp(inputPath).ensureAlpha();
      const metadata = await instance.metadata();
      return {
        inputPath,
        buffer: await instance.png().toBuffer(),
        width: metadata.width ?? 0,
        height: metadata.height ?? 0,
      };
    }),
  );

  const gap = Math.max(0, options.gap);
  const align = options.align;

  const columns = options.direction === "grid"
    ? Math.max(1, options.columns || Math.ceil(Math.sqrt(images.length)))
    : 1;
  const rows = options.direction === "grid"
    ? Math.ceil(images.length / columns)
    : options.direction === "vertical"
      ? images.length
      : 1;

  const cellWidth = Math.max(...images.map((image) => image.width));
  const cellHeight = Math.max(...images.map((image) => image.height));

  let canvasWidth = 0;
  let canvasHeight = 0;
  if (options.direction === "horizontal") {
    canvasWidth = images.reduce((sum, image) => sum + image.width, 0) + gap * (images.length - 1);
    canvasHeight = Math.max(...images.map((image) => image.height));
  } else if (options.direction === "vertical") {
    canvasWidth = Math.max(...images.map((image) => image.width));
    canvasHeight = images.reduce((sum, image) => sum + image.height, 0) + gap * (images.length - 1);
  } else {
    canvasWidth = columns * cellWidth + gap * (columns - 1);
    canvasHeight = rows * cellHeight + gap * (rows - 1);
  }

  let offsetX = 0;
  let offsetY = 0;
  const composite = images.map((image, index) => {
    let left = 0;
    let top = 0;

    if (options.direction === "horizontal") {
      left = offsetX;
      top = alignOffset(canvasHeight, image.height, align);
      offsetX += image.width + gap;
    } else if (options.direction === "vertical") {
      left = alignOffset(canvasWidth, image.width, align);
      top = offsetY;
      offsetY += image.height + gap;
    } else {
      const column = index % columns;
      const row = Math.floor(index / columns);
      left = column * (cellWidth + gap) + alignOffset(cellWidth, image.width, align);
      top = row * (cellHeight + gap) + alignOffset(cellHeight, image.height, align);
    }

    return {
      input: image.buffer,
      left,
      top,
    };
  });

  const background = hexToRgba(options.background);
  await outputImage(
    sharp({
      create: {
        width: canvasWidth,
        height: canvasHeight,
        channels: 4,
        background,
      },
    }).composite(composite),
    outputPath,
  ).toFile(outputPath);

  return {
    path: outputPath,
    format: inferFormat(outputPath),
    width: canvasWidth,
    height: canvasHeight,
  };
}

function alignOffset(containerSize: number, childSize: number, align: "start" | "center" | "end"): number {
  if (align === "start") {
    return 0;
  }
  if (align === "end") {
    return containerSize - childSize;
  }
  return Math.floor((containerSize - childSize) / 2);
}
