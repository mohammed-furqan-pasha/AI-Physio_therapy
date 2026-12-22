"use client";

import { usePathname } from "next/navigation";

export function BackgroundLayer() {
  const pathname = usePathname();
  const isLiveCameraRoute =
    pathname?.startsWith("/session") || pathname?.startsWith("/connect");

  if (isLiveCameraRoute) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-background"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background"
    >
      {/* Dark Mode Background + Restrained Contrast Overlay & Subtle Blue Atmosphere */}
      <div className="absolute inset-0 opacity-0 dark:opacity-100 transition-opacity duration-300">
        <div className="absolute inset-0 midnight-bg-dark" />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 45% at 50% -10%, rgba(37, 99, 235, 0.14), transparent 70%), linear-gradient(180deg, rgba(9, 13, 22, 0.56) 0%, rgba(9, 13, 22, 0.74) 100%)",
          }}
        />
      </div>

      {/* Light Mode Background + Restrained Light Veil & Subtle Cool-Blue Gradient */}
      <div className="absolute inset-0 opacity-100 dark:opacity-0 transition-opacity duration-300">
        <div className="absolute inset-0 midnight-bg-light" />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 80% 45% at 50% -10%, rgba(37, 99, 235, 0.06), transparent 70%), linear-gradient(180deg, rgba(248, 250, 252, 0.60) 0%, rgba(248, 250, 252, 0.78) 100%)",
          }}
        />
      </div>
    </div>
  );
}
