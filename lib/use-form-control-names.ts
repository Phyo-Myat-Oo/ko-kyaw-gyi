"use client";

import { useEffect } from "react";

const unnamedControlSelector = [
  "input:not([id]):not([name])",
  "select:not([id]):not([name])",
  "textarea:not([id]):not([name])",
].join(",");

function tokenFrom(value: string | null) {
  return (value ?? "form")
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, "-") || "form";
}

function nameUnnamedControls() {
  const ownerCounts = new Map<Element, number>();

  document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(unnamedControlSelector)
    .forEach((control) => {
      const owner = control.closest("form") ?? control.closest("[role='dialog']") ?? document.body;
      const nextIndex = (ownerCounts.get(owner) ?? 0) + 1;
      ownerCounts.set(owner, nextIndex);
      const ownerToken = tokenFrom(
        owner.getAttribute("name")
          ?? owner.getAttribute("aria-labelledby")
          ?? owner.getAttribute("class"),
      );
      control.name = `${ownerToken}-field-${nextIndex}`;
    });
}

/**
 * Keeps dynamically rendered SPA forms identifiable to browsers and password
 * managers. Existing semantic ids/names are always preserved.
 */
export function useFormControlNames() {
  useEffect(() => {
    nameUnnamedControls();
    const observer = new MutationObserver(nameUnnamedControls);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["id", "name"],
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);
}
