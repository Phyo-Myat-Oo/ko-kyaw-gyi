"use client";

import { useEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";

type MatchRoomOverlayProps = {
  children: ReactNode;
};

const focusableSelector = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export default function MatchRoomOverlay({ children }: MatchRoomOverlayProps) {
  const router = useRouter();
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("match-room-open");
    const frame = window.requestAnimationFrame(() => overlayRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove("match-room-open");
    };
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      router.back();
      return;
    }
    if (event.key !== "Tab" || !overlayRef.current) return;

    const focusable = Array.from(overlayRef.current.querySelectorAll<HTMLElement>(focusableSelector));
    if (!focusable.length) {
      event.preventDefault();
      overlayRef.current.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      aria-label="Match room"
      aria-modal="true"
      className="spa-match-overlay"
      onKeyDown={handleKeyDown}
      ref={overlayRef}
      role="dialog"
      tabIndex={-1}
    >
      {children}
    </div>
  );
}
