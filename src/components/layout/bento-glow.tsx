"use client";

import React, { useRef, useCallback, useEffect } from "react";
import { cn } from "@/lib/utils";

interface BentoGlowGridProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Shared pointer-tracking container for Midnight Clinical Bento grids.
 * Updates CSS custom properties (--glow-x, --glow-y, --glow-active) directly
 * on descendant `.bento-glow-card` elements via requestAnimationFrame without
 * triggering React re-renders. Neighboring cards receive continuous ambient
 * blue illumination as the pointer crosses card boundaries.
 */
export function BentoGlowGrid({
  children,
  className,
  ...props
}: BentoGlowGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLElement[]>([]);
  const rafRef = useRef<number | null>(null);
  const latestPosRef = useRef<{ x: number; y: number } | null>(null);

  const refreshCardCache = useCallback(() => {
    const container = containerRef.current;
    if (!container) {
      cardsRef.current = [];
      return;
    }
    cardsRef.current = Array.from(
      container.querySelectorAll<HTMLElement>(".bento-glow-card")
    );
  }, []);

  const updateCards = useCallback(() => {
    rafRef.current = null;
    const pos = latestPosRef.current;
    if (!pos) return;

    if (cardsRef.current.length === 0) {
      refreshCardCache();
    }

    cardsRef.current.forEach((card) => {
      const rect = card.getBoundingClientRect();
      const localX = pos.x - rect.left;
      const localY = pos.y - rect.top;
      card.style.setProperty("--glow-x", `${localX}px`);
      card.style.setProperty("--glow-y", `${localY}px`);
      card.style.setProperty("--glow-active", "1");
    });
  }, [refreshCardCache]);

  const handlePointerEnter = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "touch") return;
      refreshCardCache();
    },
    [refreshCardCache]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === "touch") return;
      latestPosRef.current = { x: e.clientX, y: e.clientY };
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(updateCards);
      }
    },
    [updateCards]
  );

  const handlePointerLeave = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    latestPosRef.current = null;
    cardsRef.current.forEach((card) => {
      card.style.setProperty("--glow-active", "0");
    });
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      cardsRef.current = [];
    };
  }, []);

  return (
    <div
      ref={containerRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn(className)}
      {...props}
    >
      {children}
    </div>
  );
}
