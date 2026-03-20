import fs from "node:fs";
import path from "node:path";

import {
  GoogleGenAI,
  createPartFromBase64,
  createPartFromText,
  type Content,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type GroundingMetadata,
  ThinkingLevel,
} from "@google/genai";

import { defaultImageSize, resolveModel, validateGenerateOptions, type ResolvedModel } from "./models.js";
import { dimensionsFromBuffer } from "./image.js";

export interface HistoryFile {
  model: string;
  history: Content[];
}

export interface GenerateImagesOptions {
  model: string;
  prompt: string;
  count: number;
  aspectRatio?: string;
  imageSize?: string;
  inputPaths: string[];
  groundWeb: boolean;
  groundImage: boolean;
  includeThoughts: boolean;
  thinkingLevel?: string;
  history?: HistoryFile;
}

export interface GeneratedImage {
  data: Buffer;
  mimeType: string;
  width: number;
  height: number;
  thought: boolean;
  thoughtSignature?: string;
}

export interface GeneratedTextPart {
  text: string;
  thought: boolean;
  thoughtSignature?: string;
}

export interface GenerateImagesResult {
  model: string;
  images: GeneratedImage[];
  thoughts: GeneratedImage[];
  texts: GeneratedTextPart[];
  grounding?: GroundingMetadata;
  history?: HistoryFile;
}

export class GeminiClient {
  private readonly ai: GoogleGenAI;
  private readonly resolvedModel: ResolvedModel;

  constructor(
    apiKey: string,
    model: string,
  ) {
    this.ai = new GoogleGenAI({ apiKey });
    this.resolvedModel = resolveModel(model);
  }

  get model(): ResolvedModel {
    return this.resolvedModel;
  }

  async generate(options: GenerateImagesOptions): Promise<GenerateImagesResult> {
    validateGenerateOptions({
      model: this.resolvedModel.spec,
      aspectRatio: options.aspectRatio,
      imageSize: options.imageSize,
      groundWeb: options.groundWeb,
      groundImage: options.groundImage,
      includeThoughts: options.includeThoughts,
      thinkingLevel: options.thinkingLevel,
      inputCount: options.inputPaths.length,
    });

    if (options.history && options.history.model !== this.resolvedModel.spec.id) {
      throw new Error(
        `History file was created for ${options.history.model}, but current model is ${this.resolvedModel.spec.id}.`,
      );
    }

    const count = Math.max(1, options.count || 1);
    if ((options.history || options.count > 1) && options.history && count !== 1) {
      throw new Error("History files require --count 1.");
    }

    const parts = await buildUserParts(options.prompt, options.inputPaths);
    const requestConfig = buildGenerateConfig(this.resolvedModel, options);

    const images: GeneratedImage[] = [];
    const thoughts: GeneratedImage[] = [];
    const texts: GeneratedTextPart[] = [];
    let grounding: GroundingMetadata | undefined;
    let history: HistoryFile | undefined;

    for (let index = 0; index < count; index += 1) {
      const response = options.history || options.count === 1
        ? await this.generateViaChat(parts, requestConfig, options.history?.history)
        : await this.ai.models.generateContent({
            model: this.resolvedModel.spec.id,
            contents: [{ role: "user", parts }],
            config: requestConfig,
          });

      const extracted = await extractResponse(response);
      images.push(...extracted.images);
      thoughts.push(...extracted.thoughts);
      texts.push(...extracted.texts);
      grounding = extracted.grounding;
      history = extracted.history
        ? { model: this.resolvedModel.spec.id, history: extracted.history }
        : history;
    }

    return {
      model: this.resolvedModel.spec.id,
      images,
      thoughts,
      texts,
      grounding,
      history,
    };
  }

  private async generateViaChat(
    parts: ReturnType<typeof createPartFromText>[],
    config: GenerateContentConfig,
    history?: Content[],
  ): Promise<GenerateContentResponse> {
    const chat = this.ai.chats.create({
      model: this.resolvedModel.spec.id,
      config,
      history,
    });
    const response = await chat.sendMessage({ message: parts });
    (response as GenerateContentResponse & { __nanobananaHistory?: Content[] }).__nanobananaHistory =
      chat.getHistory(false);
    return response;
  }
}

async function buildUserParts(prompt: string, inputPaths: string[]) {
  const parts = [createPartFromText(prompt)];
  for (const inputPath of inputPaths) {
    const mimeType = mimeTypeFromPath(inputPath);
    const bytes = await fs.promises.readFile(inputPath);
    parts.push(createPartFromBase64(bytes.toString("base64"), mimeType));
  }
  return parts;
}

function buildGenerateConfig(
  resolvedModel: ResolvedModel,
  options: GenerateImagesOptions,
): GenerateContentConfig {
  const config: GenerateContentConfig = {
    responseModalities: ["TEXT", "IMAGE"],
    imageConfig: {
      aspectRatio: options.aspectRatio?.trim() || "1:1",
      imageSize: defaultImageSize(resolvedModel.spec, options.imageSize),
    },
  };

  if (resolvedModel.spec.supportsThinking && (options.includeThoughts || options.thinkingLevel)) {
    config.thinkingConfig = {
      includeThoughts: options.includeThoughts,
    };
    if (options.thinkingLevel?.trim()) {
      config.thinkingConfig.thinkingLevel =
        options.thinkingLevel.trim().toLowerCase() === "minimal"
          ? ThinkingLevel.MINIMAL
          : ThinkingLevel.HIGH;
    }
  }

  if (options.groundWeb || options.groundImage) {
    config.tools = [
      {
        googleSearch: {
          searchTypes: {
            ...(options.groundWeb ? { webSearch: {} } : {}),
            ...(options.groundImage ? { imageSearch: {} } : {}),
          },
        },
      },
    ];
  }

  return config;
}

async function extractResponse(
  response: GenerateContentResponse,
): Promise<{
  images: GeneratedImage[];
  thoughts: GeneratedImage[];
  texts: GeneratedTextPart[];
  grounding?: GroundingMetadata;
  history?: Content[];
}> {
  const candidate = response.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const images: GeneratedImage[] = [];
  const thoughts: GeneratedImage[] = [];
  const texts: GeneratedTextPart[] = [];

  for (const part of parts) {
    if (part.text) {
      texts.push({
        text: part.text,
        thought: Boolean(part.thought),
        thoughtSignature: part.thoughtSignature,
      });
    }
    if (part.inlineData?.data && part.inlineData.mimeType) {
      const buffer = Buffer.from(part.inlineData.data, "base64");
      const size = await dimensionsFromBuffer(buffer);
      const image = {
        data: buffer,
        mimeType: part.inlineData.mimeType,
        width: size.width,
        height: size.height,
        thought: Boolean(part.thought),
        thoughtSignature: part.thoughtSignature,
      };
      if (part.thought) {
        thoughts.push(image);
      } else {
        images.push(image);
      }
    }
  }

  const attachedHistory = (response as GenerateContentResponse & { __nanobananaHistory?: Content[] }).__nanobananaHistory;
  return {
    images,
    thoughts,
    texts,
    grounding: candidate?.groundingMetadata,
    history: attachedHistory,
  };
}

function mimeTypeFromPath(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".png":
      return "image/png";
    case ".heic":
      return "image/heic";
    case ".heif":
      return "image/heif";
    default:
      throw new Error(`Unsupported image file type: ${filePath}`);
  }
}

export function loadHistory(filePath: string): HistoryFile {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as HistoryFile;
  if (!parsed || !Array.isArray(parsed.history) || !parsed.model) {
    throw new Error(`Invalid history file: ${filePath}`);
  }
  return parsed;
}

export function saveHistory(filePath: string, history: HistoryFile): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(history, null, 2));
}
