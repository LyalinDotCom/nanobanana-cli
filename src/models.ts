export const MODEL_FLASH_25 = "gemini-2.5-flash-image";
export const MODEL_FLASH_31 = "gemini-3.1-flash-image-preview";
export const MODEL_PRO = "gemini-3-pro-image-preview";
export const DEFAULT_MODEL_ALIAS = "banana2";

export type ThinkingLevel = "minimal" | "high";

export interface ModelSpec {
  id: string;
  aliases: string[];
  defaultImageSize: string;
  supportedAspectRatios: string[];
  supportedImageSizes: string[];
  supportsGrounding: boolean;
  supportsImageSearch: boolean;
  supportsThinking: boolean;
  supportsThinkingLevel: boolean;
  maxInputImages: number;
}

export interface ResolvedModel {
  spec: ModelSpec;
  alias: string;
}

const STANDARD_ASPECT_RATIOS = [
  "1:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
];

const FLASH_31_ASPECT_RATIOS = [
  "1:1",
  "1:4",
  "4:1",
  "1:8",
  "8:1",
  "2:3",
  "3:2",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
];

const ALL_ASPECT_RATIOS = [...FLASH_31_ASPECT_RATIOS];
const ALL_IMAGE_SIZES = ["512", "1K", "2K", "4K"];

const MODELS_BY_ID: Record<string, ModelSpec> = {
  [MODEL_FLASH_25]: {
    id: MODEL_FLASH_25,
    aliases: ["banana", "2.5"],
    defaultImageSize: "1K",
    supportedAspectRatios: STANDARD_ASPECT_RATIOS,
    supportedImageSizes: ["1K"],
    supportsGrounding: false,
    supportsImageSearch: false,
    supportsThinking: false,
    supportsThinkingLevel: false,
    maxInputImages: 3,
  },
  [MODEL_FLASH_31]: {
    id: MODEL_FLASH_31,
    aliases: ["banana2", "3.1"],
    defaultImageSize: "1K",
    supportedAspectRatios: FLASH_31_ASPECT_RATIOS,
    supportedImageSizes: ALL_IMAGE_SIZES,
    supportsGrounding: true,
    supportsImageSearch: true,
    supportsThinking: true,
    supportsThinkingLevel: true,
    maxInputImages: 14,
  },
  [MODEL_PRO]: {
    id: MODEL_PRO,
    aliases: ["pro"],
    defaultImageSize: "1K",
    supportedAspectRatios: STANDARD_ASPECT_RATIOS,
    supportedImageSizes: ["1K", "2K", "4K"],
    supportsGrounding: true,
    supportsImageSearch: false,
    supportsThinking: true,
    supportsThinkingLevel: false,
    maxInputImages: 14,
  },
};

const ALIAS_TO_MODEL_ID = new Map<string, string>();
for (const [id, spec] of Object.entries(MODELS_BY_ID)) {
  ALIAS_TO_MODEL_ID.set(id, id);
  for (const alias of spec.aliases) {
    ALIAS_TO_MODEL_ID.set(alias, id);
  }
}

export function listModelAliases(): string[] {
  return ["banana2 (default), 3.1", "banana, 2.5", "pro"];
}

export function listAllAspectRatios(): string[] {
  return [...ALL_ASPECT_RATIOS];
}

export function isValidAspectRatio(ratio: string): boolean {
  return ALL_ASPECT_RATIOS.includes(ratio.trim());
}

export function isValidImageSize(size: string): boolean {
  const normalized = normalizeImageSize(size);
  return normalized === "" || ALL_IMAGE_SIZES.includes(normalized);
}

export function defaultImageSize(spec: ModelSpec, requested?: string): string {
  const normalized = normalizeImageSize(requested ?? "");
  return normalized || spec.defaultImageSize;
}

export function normalizeImageSize(value: string): string {
  return value.trim().toUpperCase();
}

export function resolveModel(name?: string): ResolvedModel {
  const normalized = (name ?? "").trim().toLowerCase();
  if (!normalized) {
    return {
      spec: MODELS_BY_ID[MODEL_FLASH_31],
      alias: DEFAULT_MODEL_ALIAS,
    };
  }

  const known = ALIAS_TO_MODEL_ID.get(normalized);
  if (known) {
    return {
      spec: MODELS_BY_ID[known],
      alias: normalized,
    };
  }

  return {
    spec: {
      id: name!.trim(),
      aliases: [],
      defaultImageSize: "1K",
      supportedAspectRatios: ALL_ASPECT_RATIOS,
      supportedImageSizes: ALL_IMAGE_SIZES,
      supportsGrounding: true,
      supportsImageSearch: true,
      supportsThinking: true,
      supportsThinkingLevel: true,
      maxInputImages: 14,
    },
    alias: name!.trim(),
  };
}

export function validateGenerateOptions(input: {
  model: ModelSpec;
  aspectRatio?: string;
  imageSize?: string;
  groundWeb?: boolean;
  groundImage?: boolean;
  includeThoughts?: boolean;
  thinkingLevel?: string;
  inputCount?: number;
}): void {
  const {
    model,
    aspectRatio = "",
    imageSize = "",
    groundWeb = false,
    groundImage = false,
    includeThoughts = false,
    thinkingLevel = "",
    inputCount = 0,
  } = input;

  const trimmedAspect = aspectRatio.trim();
  if (trimmedAspect && !model.supportedAspectRatios.includes(trimmedAspect)) {
    throw new Error(`Aspect ratio "${trimmedAspect}" is not supported by ${model.id}.`);
  }

  const normalizedImageSize = normalizeImageSize(imageSize);
  if (normalizedImageSize && !model.supportedImageSizes.includes(normalizedImageSize)) {
    throw new Error(`Image size "${normalizedImageSize}" is not supported by ${model.id}.`);
  }

  if ((groundWeb || groundImage) && !model.supportsGrounding) {
    throw new Error(`${model.id} does not support Google Search grounding.`);
  }

  if (groundImage && !model.supportsImageSearch) {
    throw new Error(`${model.id} does not support Google Image Search grounding.`);
  }

  if (includeThoughts && !model.supportsThinking) {
    throw new Error(`${model.id} does not support thought output.`);
  }

  const normalizedThinking = thinkingLevel.trim().toLowerCase();
  if (normalizedThinking && !["minimal", "high"].includes(normalizedThinking)) {
    throw new Error('Thinking level must be "minimal" or "high".');
  }
  if (normalizedThinking && !model.supportsThinkingLevel) {
    throw new Error(`${model.id} does not support configurable thinking levels.`);
  }

  if (inputCount > model.maxInputImages) {
    throw new Error(`${model.id} supports up to ${model.maxInputImages} input images.`);
  }
}

export function resolvePatternAspectRatio(width: number, height: number): string {
  if (width === height) {
    return "1:1";
  }

  const ratio = width / height;
  const candidates = listAllAspectRatios().map((value) => {
    const [w, h] = value.split(":").map(Number);
    return { value, ratio: w / h, delta: Math.abs(w / h - ratio) };
  });
  candidates.sort((a, b) => a.delta - b.delta);
  return candidates[0]?.value ?? "1:1";
}
