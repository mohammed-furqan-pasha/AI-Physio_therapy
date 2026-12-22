"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Smartphone,
  Stethoscope,
  UserCircle,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export type AppShellRole = "doctor" | "patient";

const SIDEBAR_STORAGE_KEY = "ai-physio-sidebar-collapsed";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string;
}

const DOCTOR_NAV_ITEMS: NavItem[] = [
  {
    label: "Clinical Portal",
    href: "/dashboard",
    icon: LayoutDashboard,
    matchPrefix: "/doctor/patients",
  },
  {
    label: "New Prescription",
    href: "/doctor/prescriptions/new",
    icon: PlusCircle,
  },
];

const PATIENT_NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Start Session",
    href: "/session",
    icon: Activity,
  },
  {
    label: "Connect Camera",
    href: "/connect",
    icon: Smartphone,
  },
  {
    label: "Progress & Profile",
    href: "/profile",
    icon: UserCircle,
  },
  {
    label: "Upload Report",
    href: "/report",
    icon: FileText,
  },
];

interface AppShellProps {
  role: AppShellRole;
  userEmail?: string | null;
  clinicName?: string | null;
  pageTitle?: string;
  children: React.ReactNode;
}

export function AppShell({
  role,
  userEmail,
  clinicName,
  pageTitle,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (stored === "true") {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleCompactSignOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }, [router]);

  const navItems = role === "doctor" ? DOCTOR_NAV_ITEMS : PATIENT_NAV_ITEMS;

  const isActiveRoute = (item: NavItem) => {
    if (pathname === item.href) return true;
    if (item.matchPrefix && pathname.startsWith(item.matchPrefix)) return true;
    return false;
  };

  const renderSidebarContent = (isCollapsed: boolean, isMobile = false) => (
    <div
      className={cn(
        "flex h-full flex-col justify-between py-4",
        isCollapsed ? "px-2.5" : "px-4"
      )}
    >
      <div className="flex flex-col gap-5">
        {/* Brand + Collapse Toggle Row (fixed height so nav icons never shift vertically) */}
        <div
          className={cn(
            "flex h-10 items-center",
            isCollapsed ? "justify-center" : "justify-between px-1"
          )}
        >
          {!isCollapsed && (
            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg min-w-0"
              onClick={() => setMobileOpen(false)}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/25">
                <Stethoscope className="h-5 w-5" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="truncate text-sm font-semibold tracking-tight leading-none">
                  AI Physio
                </span>
                <span className="truncate text-[11px] text-muted-foreground mt-1 leading-none">
                  {clinicName || (role === "doctor" ? "Clinical Portal" : "Patient Rehab")}
                </span>
              </div>
            </Link>
          )}

          {isCollapsed && (
            <Link
              href="/dashboard"
              aria-label="AI Physio Home"
              title="AI Physio"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Stethoscope className="h-5 w-5" />
            </Link>
          )}

          {!isMobile && !isCollapsed && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleCollapsed}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Dedicated Expand Button when collapsed (or Role Badge when expanded) */}
        <div className={cn("flex items-center h-8", isCollapsed ? "justify-center" : "px-1")}>
          {isCollapsed && !isMobile ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-primary/10"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
          ) : (
            <Badge
              variant="outline"
              className="w-full justify-start gap-2 py-1 px-2.5 text-[11px] font-medium border-primary/30 bg-primary/10 text-primary truncate"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span className="truncate">
                {role === "doctor" ? "Clinician Workspace" : "Active Patient"}
              </span>
            </Badge>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary Navigation" className="flex flex-col gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActiveRoute(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
                aria-label={isCollapsed ? item.label : undefined}
                title={isCollapsed ? item.label : undefined}
                className={cn(
                  "group relative flex min-h-[44px] items-center rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isCollapsed ? "justify-center px-0" : "gap-3 px-3 py-2",
                  active
                    ? "bg-primary/15 text-primary border border-primary/35 shadow-[0_0_16px_rgba(37,99,235,0.16),inset_0_0_12px_rgba(96,165,250,0.12)]"
                    : "text-muted-foreground hover:bg-primary/10 hover:text-foreground border border-transparent"
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-primary"
                  />
                )}
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                  )}
                />
                <span
                  className={cn(
                    "truncate transition-opacity duration-150",
                    isCollapsed ? "sr-only" : "opacity-100"
                  )}
                >
                  {item.label}
                </span>

                {/* Accessible visual tooltip on hover/focus when collapsed */}
                {isCollapsed && (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-md opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100 z-50"
                  >
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer: Theme & Account */}
      <div className="flex flex-col gap-3 border-t border-border/70 pt-4">
        {!isCollapsed && userEmail && (
          <div className="px-2">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Signed in as
            </p>
            <p className="truncate text-xs font-medium text-foreground mt-0.5">
              {userEmail}
            </p>
          </div>
        )}

        {isCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            <ThemeToggle compact />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleCompactSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="h-10 w-10 text-muted-foreground hover:text-foreground"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1">
            <ThemeToggle />
            <SignOutButton />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden">
      {/* Desktop Fixed Left Collapsible Glass Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 sidebar-glass z-30 transition-[width] duration-200 ease-out",
          collapsed ? "lg:w-[76px]" : "lg:w-64"
        )}
      >
        {renderSidebarContent(collapsed, false)}
      </aside>

      {/* Mobile Slide-Over Drawer (always expanded inside drawer) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] sidebar-glass shadow-xl z-50 flex flex-col">
            <div className="flex items-center justify-end p-2 border-b border-border/70">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="h-10 w-10"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderSidebarContent(false, true)}
            </div>
          </aside>
        </div>
      )}

      {/* Main Scrollable Content Area (responds smoothly to sidebar collapse) */}
      <div
        className={cn(
          "flex flex-1 flex-col min-w-0 transition-[padding] duration-200 ease-out",
          collapsed ? "lg:pl-[76px]" : "lg:pl-64"
        )}
      >
        {/* Compact Top Header Bar */}
        <header className="sticky top-0 z-30 shrink-0 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-10 w-10 shrink-0"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div className="flex flex-col min-w-0">
              <h1 className="truncate text-sm font-semibold text-foreground">
                {pageTitle || (role === "doctor" ? "Clinical Portal" : "Patient Rehabilitation")}
              </h1>
              {clinicName && (
                <p className="truncate text-[11px] text-muted-foreground hidden sm:block">
                  {clinicName}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <ThemeToggle compact />
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-6 pb-10 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
