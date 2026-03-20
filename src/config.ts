import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import dotenv from "dotenv";

import { DEFAULT_MODEL_ALIAS, resolveModel } from "./models.js";

export interface UserConfig {
  apiKey?: string;
  model?: string;
  outputDir?: string;
}

function configDir(): string {
  const overrideDir = process.env.NANOBANANA_CONFIG_DIR?.trim();
  if (overrideDir) {
    return overrideDir;
  }

  const home = os.homedir();
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", "nanobanana");
  }
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "nanobanana");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "nanobanana");
}

export function configFilePath(): string {
  return path.join(configDir(), "config.json");
}

export function readUserConfig(): UserConfig {
  const file = configFilePath();
  if (!fs.existsSync(file)) {
    return {};
  }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as UserConfig;
  return parsed ?? {};
}

export function writeUserConfig(config: UserConfig): void {
  fs.mkdirSync(configDir(), { recursive: true });
  fs.writeFileSync(configFilePath(), JSON.stringify(config, null, 2));
}

export function setApiKey(apiKey: string): void {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error("API key cannot be empty.");
  }
  const current = readUserConfig();
  writeUserConfig({
    ...current,
    apiKey: trimmed,
    model: current.model || resolveModel(DEFAULT_MODEL_ALIAS).spec.id,
  });
}

export function clearApiKey(): void {
  const current = readUserConfig();
  delete current.apiKey;
  writeUserConfig(current);
}

function readLocalDotEnv(): Record<string, string> {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) {
    return {};
  }
  return dotenv.parse(fs.readFileSync(envPath, "utf8"));
}

export function resolveApiKey(cliValue?: string): string {
  const fromCli = cliValue?.trim();
  if (fromCli) {
    return fromCli;
  }

  const envKeys = [
    process.env.GEMINI_API_KEY,
    process.env.NANOBANANA_API_KEY,
    process.env.GOOGLE_API_KEY,
  ];
  for (const value of envKeys) {
    if (value?.trim()) {
      return value.trim();
    }
  }

  const config = readUserConfig();
  if (config.apiKey?.trim()) {
    return config.apiKey.trim();
  }

  const dotEnv = readLocalDotEnv();
  for (const key of ["GEMINI_API_KEY", "NANOBANANA_API_KEY", "GOOGLE_API_KEY"]) {
    const value = dotEnv[key];
    if (value?.trim()) {
      return value.trim();
    }
  }

  return "";
}

export function resolveDefaultModel(cliValue?: string): string {
  if (cliValue?.trim()) {
    return cliValue.trim();
  }
  const envModel = process.env.NANOBANANA_MODEL?.trim();
  if (envModel) {
    return envModel;
  }
  const config = readUserConfig();
  if (config.model?.trim()) {
    return config.model.trim();
  }
  return DEFAULT_MODEL_ALIAS;
}

export function maskApiKey(apiKey?: string): string {
  if (!apiKey) {
    return "not set";
  }
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) {
    return `${trimmed.slice(0, 2)}***`;
  }
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
