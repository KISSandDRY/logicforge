import fs from 'node:fs';
import path from 'node:path';
import { config, type LogLevel } from '../config';

const logsDir = path.resolve(process.cwd(), 'logs');
const logFilePath = path.join(logsDir, 'app.log');
const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024;

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function sanitizeLogString(input: string): string {
  // Replace CR/LF/tabs and strip ASCII control chars to prevent log forging (CWE-117)
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 10 || code === 13 || code === 9) {
      out += ' ';
    } else if (code >= 32 && code !== 127) {
      out += input[i];
    }
  }
  return out;
}

function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[MaxDepth]';
  if (value === null || value === undefined || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'string') return sanitizeLogString(value);
  if (value instanceof Error) {
    return {
      name: sanitizeLogString(value.name),
      message: sanitizeLogString(value.message),
      ...(config.nodeEnv !== 'production' && value.stack
        ? { stack: sanitizeLogString(value.stack) }
        : {}),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (config.nodeEnv === 'production' && k === 'stack') continue;
      out[sanitizeLogString(k)] = sanitizeLogValue(v, depth + 1);
    }
    return out;
  }
  return sanitizeLogString(String(value));
}

function rotateLogFileIfOversized(): void {
  if (!fs.existsSync(logFilePath)) return;
  const stats = fs.statSync(logFilePath);
  if (stats.size >= MAX_LOG_FILE_BYTES) {
    const backupPath = path.join(logsDir, 'app.log.1');
    fs.renameSync(logFilePath, backupPath);
  }
}

function appendToLogFile(level: Uppercase<LogLevel>, message: string, meta?: unknown): void {
  try {
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    rotateLogFileIfOversized();
    const safeMeta = meta !== undefined ? sanitizeLogValue(meta) : undefined;
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      message: sanitizeLogString(message),
      ...(safeMeta !== undefined ? { meta: safeMeta } : {}),
    });
    fs.appendFileSync(logFilePath, `${line}\n`, 'utf8');
  } catch {
    // Безпечне ігнорування помилок запису у read-only контейнерних середовищах
  }
}

function writeLog(level: LogLevel, message: string, meta?: unknown): void {
  if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[config.logLevel]) {
    return;
  }
  const cleanMsg = sanitizeLogString(message);
  const safeMeta = meta !== undefined ? sanitizeLogValue(meta) : '';

  if (config.nodeEnv !== 'test') {
    const prefix = `[${level.toUpperCase()}] ${cleanMsg}`;
    if (level === 'error') {
      console.error(prefix, safeMeta);
    } else if (level === 'warn') {
      console.warn(prefix, safeMeta);
    } else if (level === 'debug') {
      console.debug(prefix, safeMeta);
    } else {
      console.info(prefix, safeMeta);
    }
  }
  appendToLogFile(level.toUpperCase() as Uppercase<LogLevel>, cleanMsg, meta);
}

export const logger = {
  debug(message: string, meta?: unknown): void {
    writeLog('debug', message, meta);
  },
  info(message: string, meta?: unknown): void {
    writeLog('info', message, meta);
  },
  warn(message: string, meta?: unknown): void {
    writeLog('warn', message, meta);
  },
  error(message: string, meta?: unknown): void {
    writeLog('error', message, meta);
  },
};
