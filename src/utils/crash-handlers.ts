/** 未処理の例外・Promise失敗を、終了前にログへ残すためのハンドラ。 */

export interface CrashEventSource {
  on(event: string, listener: (reason: unknown) => void): unknown;
}

export interface CrashLogger {
  error(message: string): unknown;
}

export interface CrashHandlerDeps {
  process: CrashEventSource;
  logger: CrashLogger;
  exit: (code: number) => void;
  /** ログをファイルへ書き切るまで待つ。失敗・停止しても終了は止めない。 */
  flush: () => Promise<void>;
  flushTimeoutMs?: number;
}

const DEFAULT_FLUSH_TIMEOUT_MS = 3000;

export function formatCrashReason(reason: unknown): string {
  if (reason instanceof Error) {
    return reason.stack ?? `${reason.name}: ${reason.message}`;
  }
  if (typeof reason === "string") return reason;
  if (reason === undefined) return "undefined";
  try {
    return JSON.stringify(reason);
  } catch {
    return String(reason);
  }
}

function waitWithTimeout(task: Promise<void>, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    task
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        resolve();
      });
  });
}

export function registerCrashHandlers(deps: CrashHandlerDeps): void {
  const timeoutMs = deps.flushTimeoutMs ?? DEFAULT_FLUSH_TIMEOUT_MS;
  let crashing = false;

  const handle = (kind: string) => (reason: unknown) => {
    if (crashing) return;
    crashing = true;
    deps.logger.error(`💥 ${kind} でプロセスを終了します: ${formatCrashReason(reason)}`);
    let flushing: Promise<void>;
    try {
      flushing = deps.flush();
    } catch {
      flushing = Promise.resolve();
    }
    void waitWithTimeout(flushing, timeoutMs).then(() => deps.exit(1));
  };

  deps.process.on("uncaughtException", handle("uncaughtException"));
  deps.process.on("unhandledRejection", handle("unhandledRejection"));
}
