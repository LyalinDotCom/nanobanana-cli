export interface OutputTiming {
  totalMs: number;
}

export interface OutputContext {
  json: boolean;
  quiet: boolean;
  verbose: boolean;
  noColor: boolean;
}

export class CLIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CLIError";
  }
}

function color(code: number, input: string, enabled: boolean): string {
  if (!enabled) {
    return input;
  }
  return `\u001b[${code}m${input}\u001b[0m`;
}

export class Formatter {
  constructor(private readonly context: OutputContext) {}

  get jsonMode(): boolean {
    return this.context.json;
  }

  info(message: string): void {
    if (this.context.json || this.context.quiet) {
      return;
    }
    process.stdout.write(`${message}\n`);
  }

  progress(message: string): void {
    if (this.context.json || this.context.quiet) {
      return;
    }
    process.stdout.write(`${color(36, ">", !this.context.noColor)} ${message}\n`);
  }

  imageSaved(filePath: string, width?: number, height?: number): void {
    if (this.context.json || this.context.quiet) {
      return;
    }
    const suffix = width && height ? ` (${width}x${height})` : "";
    process.stdout.write(`${color(32, "saved", !this.context.noColor)} ${filePath}${suffix}\n`);
  }

  success(command: string, data: Record<string, unknown>, timing?: OutputTiming): void {
    if (this.context.json) {
      process.stdout.write(
        `${JSON.stringify({ ok: true, command, ...data, timing }, null, 2)}\n`,
      );
      return;
    }

    if (this.context.verbose && timing) {
      process.stdout.write(`${color(32, "ok", !this.context.noColor)} ${command} (${timing.totalMs}ms)\n`);
    }
  }

  error(command: string, code: string, message: string, hint?: string): never {
    if (this.context.json) {
      process.stderr.write(
        `${JSON.stringify({ ok: false, command, error: { code, message, hint } }, null, 2)}\n`,
      );
    } else {
      process.stderr.write(`${color(31, "error", !this.context.noColor)} ${code}: ${message}\n`);
      if (hint) {
        process.stderr.write(`${hint}\n`);
      }
    }
    throw new CLIError(message);
  }
}
