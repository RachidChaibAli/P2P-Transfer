/**
 * Console logger with a minimum level.
 *
 * Development builds log everything. Production builds log only warnings and
 * errors, because debug output includes SDP and ICE candidates (IP addresses).
 * To enable full logs in production, run in the browser console:
 *   localStorage.setItem('p2p_debug', '1')
 * and reload the page.
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;
type LogLevel = keyof typeof LEVELS;

export const DEBUG_STORAGE_KEY = 'p2p_debug';

function readDebugFlag(): boolean {
  try {
    return globalThis.localStorage?.getItem(DEBUG_STORAGE_KEY) === '1';
  } catch {
    // Storage can be blocked (privacy settings, sandboxed iframes): keep the default level.
    return false;
  }
}

export const isDebugLoggingEnabled = import.meta.env.DEV || readDebugFlag();

const minLevel = isDebugLoggingEnabled ? LEVELS.debug : LEVELS.warn;

const getTimestamp = () => new Date().toISOString().slice(11, 23);

function emit(level: LogLevel, args: unknown[]): void {
  if (LEVELS[level] < minLevel) return;
  console[level](`[${level.toUpperCase()} ${getTimestamp()}]`, ...args);
}

export const logger = {
  debug: (...args: unknown[]): void => emit('debug', args),
  info: (...args: unknown[]): void => emit('info', args),
  warn: (...args: unknown[]): void => emit('warn', args),
  error: (...args: unknown[]): void => emit('error', args),
};
