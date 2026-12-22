"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { fetchProfileDetails, updateOwnPatientFullName } from "@/lib/supabase/profile";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { fetchProfileFullStats } from "@/lib/supabase/session-stats";
import { levelProgress } from "@/lib/gamification/xp";
import { ProfileStats, CalendarDay } from "@/types/gamification";
import { ProfileFullStats } from "@/types/profile-stats";
import { AppShell } from "@/components/layout/app-shell";
import { BentoGlowGrid } from "@/components/layout/bento-glow";
import { ActivityHeatmap } from "@/components/profile/activity-heatmap";
import { StatsGrid } from "@/components/profile/stats-grid";
import { ExerciseBreakdown } from "@/components/profile/exercise-breakdown";
import { PainRangeBreakdown } from "@/components/profile/pain-range-breakdown";
import { RecentSessionsList } from "@/components/profile/recent-sessions-list";
import { GuardianCareCard } from "@/components/profile/guardian-care-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  AlertCircle,
  Activity,
  Check,
  Flame,
  Loader2,
  Pencil,
  RefreshCw,
  Trophy,
  User,
  Zap,
} from "lucide-react";

// Code-split Recharts bundle to prevent 2200+ modules from blocking initial compilation
const WeeklyActivityChart = dynamic(
  () =>
    import("@/components/profile/weekly-activity-chart").then(
      (mod) => mod.WeeklyActivityChart
    ),
  {
    ssr: false,
    loading: () => (
      <Card className="bento-glow-card h-full">
        <CardHeader>
          <CardTitle className="text-base">Last 14 days</CardTitle>
        </CardHeader>
        <CardContent className="h-60">
          <div className="h-full w-full animate-pulse rounded-md bg-muted" />
        </CardContent>
      </Card>
    ),
  }
);

function getInitials(fullName?: string | null): string {
  if (!fullName) return "";
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<ProfileStats | null>(null);
  const [stats, setStats] = useState<ProfileFullStats | null>(null);
  const [calendarDays, setCalendarDays] = useState<CalendarDay[] | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorDetails, setErrorDetails] = useState<{
    message: string;
    code?: string;
  } | null>(null);

  const loadProfileData = useCallback(async () => {
    setLoading(true);
    setCalendarLoading(true);
    setErrorDetails(null);
    try {
      // TASK 003.5: Consolidate calendar fetch with profile data to eliminate duplicate network calls
      const [profileResult, statsResult, calendarRes] = await Promise.all([
        fetchProfileDetails(),
        fetchProfileFullStats().catch((err) => {
          console.warn("Could not load session stats:", err);
          return null;
        }),
        fetch("/api/calendar")
          .then((res) => (res.ok ? res.json() : { days: [] }))
          .then((data) => data.days ?? [])
          .catch(() => []),
      ]);

      if (profileResult.error || !profileResult.profile) {
        setErrorDetails({
          message:
            profileResult.error || "Profile details could not be retrieved.",
          code: profileResult.errorCode ?? undefined,
        });
        setProfile(null);
      } else {
        setProfile(profileResult.profile);
      }
      setStats(statsResult);
      setCalendarDays(calendarRes);
      setCalendarLoading(false);
    } catch (err) {
      setErrorDetails({
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading your profile.",
      });
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  return (
    <AppShell role="patient" pageTitle="Progress & Profile">
      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Loading your rehabilitation progress...
          </div>
        </div>
      ) : !profile ? (
        <div className="flex justify-center py-8">
          <Card className="w-full max-w-lg border-destructive/30 bg-destructive/5 bento-glow-card">
            <CardContent className="flex flex-col items-center justify-center p-6 text-center gap-3">
              <AlertCircle className="h-10 w-10 text-destructive" />
              <p className="font-semibold text-lg text-foreground">
                Couldn&apos;t load your profile
              </p>
              <p className="text-xs text-muted-foreground max-w-md">
                {errorDetails?.message ||
                  "Profile data could not be retrieved from the database."}
              </p>
              {errorDetails?.code && (
                <span className="font-mono text-[11px] text-muted-foreground bg-muted/40 px-2 py-0.5 rounded">
                  Error Code: {errorDetails.code}
                </span>
              )}
              <div className="flex items-center gap-3 mt-3">
                <Button
                  variant="default"
                  size="sm"
                  onClick={loadProfileData}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/dashboard">Back to Dashboard</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <BentoGlowGrid className="space-y-6">
          {/* Row 1: Hero Profile Card (8 cols) + Guardian Card (4 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-8">
              <ProfileHeader
                profile={profile}
                onFullNameSaved={(nextName) =>
                  setProfile((prev) =>
                    prev ? { ...prev, fullName: nextName } : prev
                  )
                }
              />
            </div>
            <div className="lg:col-span-4">
              <GuardianCareCard
                info={{
                  age: profile.age ?? null,
                  guardianName: profile.guardianName ?? null,
                  guardianRelation: profile.guardianRelation ?? null,
                  guardianPhone: profile.guardianPhone ?? null,
                  guardianEmail: profile.guardianEmail ?? null,
                }}
                onSaved={(info) => setProfile({ ...profile, ...info })}
              />
            </div>
          </div>

          {/* Row 2: 4-Column KPI Bento Row */}
          {stats && <StatsGrid stats={stats} />}

          {/* Onboarding Welcome Banner when 0 sessions */}
          {stats && stats.totalSessions === 0 && (
            <Card className="border-dashed bg-muted/20 bento-glow-card">
              <CardContent className="flex flex-col items-center justify-center p-6 text-center">
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-400">
                  <Activity className="h-5 w-5" />
                </div>
                <p className="font-semibold text-sm text-foreground">
                  Welcome to your Physical Therapy Profile!
                </p>
                <p className="text-xs text-muted-foreground max-w-md mt-1">
                  Your clinical rehabilitation journey begins here. Complete your
                  first exercise session from the Dashboard to start earning XP,
                  extending streaks, and logging your recovery progress.
                </p>
                <Button variant="outline" size="sm" className="mt-4 text-xs" asChild>
                  <Link href="/dashboard">Go to Dashboard</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Row 3: 14-Day Chart (7 cols) + Breakdowns (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className={stats && (stats.exerciseBreakdown.length > 0 || stats.painRangeBreakdown.some((r) => r.sessionCount > 0)) ? "lg:col-span-7" : "lg:col-span-12"}>
              <WeeklyActivityChart
                calendarDays={calendarDays}
                loading={calendarLoading}
              />
            </div>
            {stats && (stats.exerciseBreakdown.length > 0 || stats.painRangeBreakdown.some((r) => r.sessionCount > 0)) && (
              <div className="lg:col-span-5 flex flex-col gap-6">
                <ExerciseBreakdown entries={stats.exerciseBreakdown} />
                <PainRangeBreakdown ranges={stats.painRangeBreakdown} />
              </div>
            )}
          </div>

          {/* Row 4: Full-Width 365-Day Activity Heatmap */}
          <ActivityHeatmap
            calendarDays={calendarDays}
            loading={calendarLoading}
          />

          {/* Row 5: Full-Width Recent Sessions */}
          {stats && <RecentSessionsList sessions={stats.recentSessions} />}
        </BentoGlowGrid>
      )}
    </AppShell>
  );
}

function ProfileHeader({
  profile,
  onFullNameSaved,
}: {
  profile: ProfileStats;
  onFullNameSaved: (fullName: string) => void;
}) {
  const { level, progress } = levelProgress(profile.xpTotal);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile.fullName || "");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const initials = getInitials(profile.fullName);
  const progressPct = Math.min(100, Math.max(0, Math.round(progress * 100)));

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setSavingName(true);
    setNameError(null);
    const res = await updateOwnPatientFullName(nameInput);
    setSavingName(false);
    if (!res.success || !res.fullName) {
      setNameError(res.error || "Could not save your name.");
      return;
    }
    onFullNameSaved(res.fullName);
    setEditingName(false);
    toast.success("Display name updated.");
  }

  return (
    <Card className="bento-glow-card h-full overflow-hidden">
      <div className="bg-gradient-to-br from-blue-500/10 via-sky-500/5 to-transparent p-6 flex flex-col gap-5 h-full justify-between">
        {/* Patient Display Name Row */}
        <div className="flex flex-col gap-2 border-b border-border/70 pb-4">
          {!editingName ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25 font-semibold text-sm">
                  {initials || <User className="h-5 w-5" />}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Patient Profile
                  </p>
                  <p className="truncate text-base font-semibold text-foreground">
                    {profile.fullName ||
                      "Not set yet — add your name for your clinician"}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setNameInput(profile.fullName || "");
                  setNameError(null);
                  setEditingName(true);
                }}
                className="h-8 text-xs shrink-0"
              >
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                {profile.fullName ? "Edit Name" : "Add Name"}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSaveName} className="flex flex-col gap-2">
              <label
                htmlFor="profile-full-name"
                className="text-xs font-medium text-muted-foreground"
              >
                Full Name (visible to your assigned clinician)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="profile-full-name"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    setNameError(null);
                  }}
                  placeholder="Enter your full name"
                  maxLength={100}
                  disabled={savingName}
                  className="h-9 text-sm"
                />
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingName}
                    className="h-9 text-xs"
                  >
                    {savingName ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                    ) : (
                      <Check className="h-3.5 w-3.5 mr-1" />
                    )}
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingName(false)}
                    disabled={savingName}
                    className="h-9 text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
              {nameError && (
                <p className="text-xs text-destructive">{nameError}</p>
              )}
            </form>
          )}
        </div>

        {/* Level, XP & Gradient Progress */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/30 bg-blue-500/15 px-3 py-1 text-sm font-bold text-blue-600 dark:text-blue-400">
                <Trophy className="h-4 w-4" />
                Level {level}
              </span>
              <span className="text-xs text-muted-foreground">
                {progressPct}% to Level {level + 1}
              </span>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400">
              <Zap className="h-3.5 w-3.5" />
              {profile.xpTotal} XP total
            </span>
          </div>

          <div
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Level progress"
            className="h-2.5 w-full overflow-hidden rounded-full bg-muted/80"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Streak Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xl font-bold tabular-nums text-foreground">
                {profile.currentStreak}
              </p>
              <p className="text-xs text-muted-foreground">Current streak</p>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-violet-500/25 bg-violet-500/10 p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/20 text-violet-600 dark:text-violet-400">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xl font-bold tabular-nums text-foreground">
                {profile.longestStreak}
              </p>
              <p className="text-xs text-muted-foreground">Longest streak</p>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
