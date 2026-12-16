import { AsyncLocalStorage } from "node:async_hooks";

type WaitUntilFn = (promise: Promise<unknown>) => void;

const waitUntilStorage = new AsyncLocalStorage<WaitUntilFn | undefined>();

export function runWithWaitUntil<T>(
  waitUntil: WaitUntilFn | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  return waitUntilStorage.run(waitUntil, fn);
}

function resolveVercelRequestContextWaitUntil(): WaitUntilFn | undefined {
  try {
    const symbol = Symbol.for("@vercel/request-context");
    const holder = (globalThis as Record<symbol, { get?: () => { waitUntil?: WaitUntilFn } }>)[
      symbol
    ];
    return holder?.get?.()?.waitUntil;
  } catch {
    return undefined;
  }
}

export function scheduleBackgroundTask(promise: Promise<unknown>): void {
  const safe = promise.catch((error) => {
    console.error(
      "Background task failed",
      error instanceof Error ? error.message : "unknown error",
    );
  });

  const waitUntil = waitUntilStorage.getStore() ?? resolveVercelRequestContextWaitUntil();
  if (typeof waitUntil === "function") {
    waitUntil(safe);
    return;
  }

  void safe;
}
