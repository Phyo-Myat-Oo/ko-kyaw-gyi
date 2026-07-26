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

/**
 * Keeps dynamically rendered SPA forms identifiable to browsers and password
 * managers. Existing semantic ids/names are always preserved.
 */
export function useFormControlNames() {
  useEffect(() => {
    let nextControlIndex = 0;

    const nameControl = (control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
      if (control.id || control.name) return;
      const owner = control.closest("form") ?? control.closest("[role='dialog']") ?? document.body;
      const ownerToken = tokenFrom(
        owner.getAttribute("name")
          ?? owner.getAttribute("aria-labelledby")
          ?? owner.getAttribute("class"),
      );
      nextControlIndex += 1;
      control.name = `${ownerToken}-field-${nextControlIndex}`;
    };

    const nameControlsWithin = (root: ParentNode) => {
      if (root instanceof HTMLInputElement || root instanceof HTMLSelectElement || root instanceof HTMLTextAreaElement) {
        nameControl(root);
      }
      root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(unnamedControlSelector)
        .forEach(nameControl);
    };

    nameControlsWithin(document.body);
    const observer = new MutationObserver((records) => {
      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (node instanceof Element) nameControlsWithin(node);
        });
      });
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);
}
