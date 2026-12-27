export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function upsolveStorageKey(handle: string): string {
  return `parakh:upsolve:${handle.toLowerCase()}`;
}

export function loadUpsolveDone(
  handle: string,
  storage: StorageLike | undefined =
    typeof window !== "undefined" ? window.localStorage : undefined,
): Set<string> {
  if (!storage) {
    return new Set();
  }
  try {
    const raw = storage.getItem(upsolveStorageKey(handle));
    if (!raw) {
      return new Set();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return new Set();
    }
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

export function saveUpsolveDone(
  handle: string,
  done: ReadonlySet<string>,
  storage: StorageLike | undefined =
    typeof window !== "undefined" ? window.localStorage : undefined,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(upsolveStorageKey(handle), JSON.stringify([...done].sort()));
  } catch {
    // ignore storage quota errors
  }
}

export function toggleUpsolveDone(
  done: ReadonlySet<string>,
  problemKey: string,
): Set<string> {
  const next = new Set(done);
  if (next.has(problemKey)) {
    next.delete(problemKey);
  } else {
    next.add(problemKey);
  }
  return next;
}
