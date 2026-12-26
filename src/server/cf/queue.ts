import { REQUEST_GAP_MS } from "../../shared/config.js";

let chain: Promise<void> = Promise.resolve();
let lastRequestStart = 0;
const inFlight = new Map<string, Promise<unknown>>();

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    while (true) {
      const wait = lastRequestStart + REQUEST_GAP_MS - Date.now();
      if (wait <= 0) {
        break;
      }
      await delay(wait);
    }
    lastRequestStart = Date.now();
    return fn();
  };

  const result = chain.then(run, run);
  chain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

export function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fn().finally(() => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  });
  inFlight.set(key, promise);
  return promise;
}
