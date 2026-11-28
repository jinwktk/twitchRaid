import { EventEmitter } from "events";
import { describe, expect, it, vi } from "vitest";
import {
  formatCrashReason,
  registerCrashHandlers,
} from "../../src/utils/crash-handlers";

function setup(flush: () => Promise<void> = async () => undefined) {
  const processLike = new EventEmitter();
  const logger = { error: vi.fn() };
  const exit = vi.fn();
  const flushSpy = vi.fn(flush);
  registerCrashHandlers({
    process: processLike,
    logger,
    exit,
    flush: flushSpy,
  });
  return { processLike, logger, exit, flush: flushSpy };
}

describe("formatCrashReason", () => {
  it("uses the stack trace of an Error", () => {
    const error = new Error("boom");
    expect(formatCrashReason(error)).toContain("Error: boom");
    expect(formatCrashReason(error)).toContain("crash-handlers.test.ts");
  });

  it("stringifies non-Error values", () => {
    expect(formatCrashReason("text")).toBe("text");
    expect(formatCrashReason({ code: 1 })).toBe('{"code":1}');
    expect(formatCrashReason(undefined)).toBe("undefined");
  });
});

describe("registerCrashHandlers", () => {
  it("logs an uncaught exception with its stack, flushes, then exits with 1", async () => {
    const { processLike, logger, exit, flush } = setup();

    processLike.emit("uncaughtException", new Error("socket closed"));

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    expect(logger.error).toHaveBeenCalledTimes(1);
    const message = logger.error.mock.calls[0][0] as string;
    expect(message).toContain("uncaughtException");
    expect(message).toContain("Error: socket closed");
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush.mock.invocationCallOrder[0]).toBeLessThan(
      exit.mock.invocationCallOrder[0]
    );
  });

  it("logs an unhandled rejection reason, then exits with 1", async () => {
    const { processLike, logger, exit } = setup();

    processLike.emit("unhandledRejection", new Error("fetch failed"));

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
    const message = logger.error.mock.calls[0][0] as string;
    expect(message).toContain("unhandledRejection");
    expect(message).toContain("Error: fetch failed");
  });

  it("does not wait for the flush forever", async () => {
    vi.useFakeTimers();
    try {
      const { processLike, exit } = setup(() => new Promise(() => undefined));
      processLike.emit("uncaughtException", new Error("hang"));

      await vi.advanceTimersByTimeAsync(5000);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("still exits when the flush itself fails", async () => {
    const { processLike, exit } = setup(async () => {
      throw new Error("disk full");
    });

    processLike.emit("uncaughtException", new Error("first"));

    await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
  });

  it("handles only the first crash when several arrive at once", async () => {
    const { processLike, logger, exit } = setup();

    processLike.emit("uncaughtException", new Error("first"));
    processLike.emit("unhandledRejection", new Error("second"));

    await vi.waitFor(() => expect(exit).toHaveBeenCalled());
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
