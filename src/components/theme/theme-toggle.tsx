"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useClinicalTheme } from "@/components/theme/theme-provider";

interface ThemeToggleProps {
  compact?: boolean;
}

export function ThemeToggle({ compact = false }: ThemeToggleProps) {
  const { theme, toggleTheme } = useClinicalTheme();
  const isDark = theme === "dark";

  return (
    <Button
      type="button"
      variant="outline"
      size={compact ? "icon" : "sm"}
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Switch to light theme" : "Switch to dark theme"}
      className={compact ? "h-10 w-10 shrink-0" : "h-9 gap-2 text-xs"}
    >
      {isDark ? (
        <>
          <Sun className="h-4 w-4 text-warning" />
          {!compact && <span>Light</span>}
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-primary" />
          {!compact && <span>Dark</span>}
        </>
      )}
    </Button>
  );
}
