"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { fetchProfileDetails, updateOwnPatientFullName } from "@/lib/supabase/profile";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { fetchProfileFullStats } from "@/lib/supabase/session-stats";
import { levelProgress } from "@/lib/gamification/xp";
import { ProfileStats, GuardianInfo, CalendarDay } from "@/types/gamification";
import { ProfileFullStats } from "@/types/profile-stats";
import { ActivityHeatmap } from "@/components/profile/activity-heatmap";
import { StatsGrid } from "@/components/profile/stats-grid";
import { ExerciseBreakdown } from "@/components/profile/exercise-breakdown";
import { PainRangeBreakdown } from "@/components/profile/pain-range-breakdown";
import { RecentSessionsList } from "@/components/profile/recent-sessions-list";
import { GuardianCareCard } from "@/components/profile/guardian-care-card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import {
  AlertCircle,
  ArrowLeft,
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
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Last 14 days</CardTitle>
        </CardHeader>
        <CardContent className="h-56">
          <div className="h-full w-full animate-pulse rounded-md bg-muted" />
        </CardContent>
      </Card>
    ),
  }
);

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
    <main className="flex min-h-screen flex-col items-center gap-6 p-6 py-8">
      <div className="flex w-full max-w-3xl items-center justify-between">
        <Button variant="ghost" size="sm" asChild className="min-h-[40px]">
          <Link href="/dashboard">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Dashboard
          </Link>
        </Button>
        <ThemeToggle compact />
      </div>

      {loading ? (
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      ) : !profile ? (
        <Card className="w-full max-w-lg border-destructive/30 bg-destructive/5">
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
      ) : (
        <div className="flex w-full max-w-3xl flex-col gap-6">
          <ProfileHeader
            profile={profile}
            onFullNameSaved={(nextName) =>
              setProfile((prev) => (prev ? { ...prev, fullName: nextName } : prev))
            }
          />

          {stats && <StatsGrid stats={stats} />}

          <WeeklyActivityChart calendarDays={calendarDays} loading={calendarLoading} />

          {stats && stats.totalSessions === 0 && (
            <Card className="border-dashed bg-muted/20">
              <CardContent className="flex flex-col items-center justify-center p-6 text-center">
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-teal-500/10 text-teal-400">
                  <Activity className="h-5 w-5" />
                </div>
                <p className="font-semibold text-sm">Welcome to your Physical Therapy Profile!</p>
                <p className="text-xs text-muted-foreground max-w-md mt-1">
                  Your clinical rehabilitation journey begins here. Complete your first exercise session from the Dashboard to start earning XP, extending streaks, and logging your recovery progress.
                </p>
                <Button variant="outline" size="sm" className="mt-4 text-xs" asChild>
                  <Link href="/dashboard">Go to Dashboard</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {stats && <ExerciseBreakdown entries={stats.exerciseBreakdown} />}

          {stats && <PainRangeBreakdown ranges={stats.painRangeBreakdown} />}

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

          {stats && <RecentSessionsList sessions={stats.recentSessions} />}

          <Card>
            <CardContent className="p-6">
              <p className="mb-4 text-base font-semibold">Activity — last 365 days</p>
              <ActivityHeatmap calendarDays={calendarDays} loading={calendarLoading} />
            </CardContent>
          </Card>
        </div>
      )}
    </main>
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
    <Card>
      <CardContent className="flex flex-col gap-4 p-6">
        {/* Patient Display Name Row */}
        <div className="flex flex-col gap-2 border-b border-border pb-4">
          {!editingName ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/25">
                  <User className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                    Patient Name
                  </p>
                  <p className="truncate text-sm font-semibold text-foreground">
                    {profile.fullName || "Not set yet — add your name for your clinician"}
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
              <label htmlFor="profile-full-name" className="text-xs font-medium text-muted-foreground">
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
                  <Button type="submit" size="sm" disabled={savingName} className="h-9 text-xs">
                    {savingName ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Check className="h-3.5 w-3.5 mr-1" />}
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
              {nameError && <p className="text-xs text-destructive">{nameError}</p>}
            </form>
          )}
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-6 w-6 text-amber-500" />
            <div>
              <p className="text-2xl font-bold">Level {level}</p>
              <p className="text-xs text-muted-foreground">{Math.round(progress * 100)}% to level {level + 1}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <Zap className="h-4 w-4 text-amber-500" />
            {profile.xpTotal} XP total
          </div>
        </div>

        <ProgressBar value={progress} />

        <div className="grid grid-cols-2 gap-4 pt-2">
          <div className="flex items-center gap-2 rounded-md border p-3">
            <Flame className="h-5 w-5 text-orange-500" />
            <div>
              <p className="text-lg font-bold">{profile.currentStreak}</p>
              <p className="text-xs text-muted-foreground">Current streak</p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-md border p-3">
            <Trophy className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-lg font-bold">{profile.longestStreak}</p>
              <p className="text-xs text-muted-foreground">Longest streak</p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
