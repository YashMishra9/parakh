function storageKey(handle: string): string {
  return `parakh:plan:${handle.trim().toLowerCase()}`;
}

export function loadPlanDone(handle: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(storageKey(handle));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string"));
  } catch {
    return new Set();
  }
}

export function savePlanDone(handle: string, done: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(storageKey(handle), JSON.stringify([...done]));
  } catch {
    // ignore storage quota errors
  }
}

export function togglePlanDone(
  prev: ReadonlySet<string>,
  key: string,
): Set<string> {
  const next = new Set(prev);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  return next;
}
