export type ShortcutAction = "focus-input" | "clear-and-home" | null;

export interface ShortcutInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isEditableTarget: boolean;
  isModalOpen: boolean;
}

export function resolveShortcut(input: ShortcutInput): ShortcutAction {
  if (input.ctrlKey || input.metaKey || input.altKey) {
    return null;
  }

  if (input.key === "/" && !input.isEditableTarget && !input.isModalOpen) {
    return "focus-input";
  }

  if (input.key === "Escape" && !input.isModalOpen) {
    return "clear-and-home";
  }

  return null;
}
