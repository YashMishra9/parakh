import { describe, expect, it } from "vitest";
import { resolveShortcut } from "./keyboard.js";

describe("resolveShortcut", () => {
  it("focuses handle input on / outside editable fields and modals", () => {
    expect(
      resolveShortcut({ key: "/", isEditableTarget: false, isModalOpen: false }),
    ).toBe("focus-input");
    expect(
      resolveShortcut({ key: "/", isEditableTarget: true, isModalOpen: false }),
    ).toBeNull();
    expect(
      resolveShortcut({ key: "/", isEditableTarget: false, isModalOpen: true }),
    ).toBeNull();
    expect(
      resolveShortcut({
        key: "/",
        ctrlKey: true,
        isEditableTarget: false,
        isModalOpen: false,
      }),
    ).toBeNull();
  });

  it("clears and returns home on Escape unless a modal is open", () => {
    expect(
      resolveShortcut({ key: "Escape", isEditableTarget: true, isModalOpen: false }),
    ).toBe("clear-and-home");
    expect(
      resolveShortcut({ key: "Escape", isEditableTarget: false, isModalOpen: false }),
    ).toBe("clear-and-home");
    expect(
      resolveShortcut({ key: "Escape", isEditableTarget: false, isModalOpen: true }),
    ).toBeNull();
  });
});
