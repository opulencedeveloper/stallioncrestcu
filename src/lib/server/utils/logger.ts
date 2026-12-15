import config from "../config";
import { LogLevel } from "./enum";
import { LogMetadata } from "./interface";
import { requestContext } from "./request-context";

// One line per event. Metadata carries ids only: never emails (mask them
// with logger.maskEmail), passwords, codes, tokens or connection strings.
class Logger {
  private format(level: LogLevel, message: string, metadata?: LogMetadata, error?: unknown) {
    const requestId = requestContext.get()?.requestId;
    const all = requestId ? { requestId, ...metadata } : metadata;
    let formatted = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;

    if (all && Object.keys(all).length > 0) {
      formatted += ` | Metadata: ${JSON.stringify(all)}`;
    }

    if (error instanceof Error) {
      formatted += ` | Error: ${error.message}`;
      if (!config.isProduction && error.stack) formatted += `\n${error.stack}`;
    } else if (error !== undefined) {
      formatted += ` | Error: ${String(error)}`;
    }

    return formatted;
  }

  info(message: string, metadata?: LogMetadata) {
    if (!config.isProduction) console.info(this.format(LogLevel.Info, message, metadata));
  }

  warn(message: string, metadata?: LogMetadata) {
    console.warn(this.format(LogLevel.Warn, message, metadata));
  }

  error(message: string, error?: unknown, metadata?: LogMetadata) {
    console.error(this.format(LogLevel.Error, message, metadata, error));
  }

  debug(message: string, metadata?: LogMetadata) {
    if (!config.isProduction) console.debug(this.format(LogLevel.Debug, message, metadata));
  }

  // "j***@example.com": enough to tell messages apart in a log, not enough
  // to collect addresses from it.
  maskEmail(email: string) {
    const [local, domain] = email.split("@");
    if (!domain) return "***";
    return `${local.slice(0, 1)}***@${domain}`;
  }
}

export const logger = new Logger();
