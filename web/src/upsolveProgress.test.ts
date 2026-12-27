import { describe, expect, it } from "vitest";
import {
  loadUpsolveDone,
  saveUpsolveDone,
  toggleUpsolveDone,
  upsolveStorageKey,
  type StorageLike,
} from "./upsolveProgress.js";

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("upsolveProgress", () => {
  it("persists three marked problems across simulated reload", () => {
    const storage = createMemoryStorage();
    let done = loadUpsolveDone("Fefer_Ivan", storage);
    expect(done.size).toBe(0);

    done = toggleUpsolveDone(done, "1582/F2");
    done = toggleUpsolveDone(done, "1340/C");
    done = toggleUpsolveDone(done, "1322/C");
    saveUpsolveDone("Fefer_Ivan", done, storage);

    // Simulate reload with case-insensitive handle
    const reloaded = loadUpsolveDone("fefer_ivan", storage);
    expect(upsolveStorageKey("Fefer_Ivan")).toBe("parakh:upsolve:fefer_ivan");
    expect([...reloaded].sort()).toEqual(["1322/C", "1340/C", "1582/F2"]);

    // Toggle one off and verify two stay
    const updated = toggleUpsolveDone(reloaded, "1340/C");
    saveUpsolveDone("fefer_ivan", updated, storage);
    expect([...loadUpsolveDone("Fefer_Ivan", storage)].sort()).toEqual([
      "1322/C",
      "1582/F2",
    ]);
  });
});
