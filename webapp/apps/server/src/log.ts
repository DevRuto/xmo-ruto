export interface Logger {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  debug(...args: unknown[]): void;
}

export function createLogger(scope = "xmo"): Logger {
  const stamp = () => new Date().toISOString();
  return {
    info: (...args) => console.log(`[${stamp()}] [${scope}]`, ...args),
    warn: (...args) => console.warn(`[${stamp()}] [${scope}] WARN`, ...args),
    error: (...args) => console.error(`[${stamp()}] [${scope}] ERROR`, ...args),
    debug: (...args) => {
      if (process.env.XMO_DEBUG) console.log(`[${stamp()}] [${scope}] DEBUG`, ...args);
    },
  };
}

export const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};
