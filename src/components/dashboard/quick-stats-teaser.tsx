"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchProfile } from "@/lib/supabase/profile";
import { levelProgress } from "@/lib/gamification/xp";
import { ProfileStats } from "@/types/gamification";
import { Flame, Trophy, ChevronRight } from "lucide-react";

let inFlightQuickStatsProfile: Promise<ProfileStats | null> | null = null;

function fetchProfileDeduped(): Promise<ProfileStats | null> {
  if (inFlightQuickStatsProfile) return inFlightQuickStatsProfile;
  const promise = fetchProfile().finally(() => {
    inFlightQuickStatsProfile = null;
  });
  inFlightQuickStatsProfile = promise;
  return promise;
}

export function QuickStatsTeaser() {
  const [profile, setProfile] = useState<ProfileStats | null>(null);

  useEffect(() => {
    let active = true;
    fetchProfileDeduped().then((res) => {
      if (active) setProfile(res);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!profile) return null;

  const { level } = levelProgress(profile.xpTotal);

  return (
    <Link
      href="/profile"
      className="bento-glow-card flex w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/50 hover:bg-elevated/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <Trophy className="h-4 w-4 text-warning" />
          Level {level}
        </span>
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <Flame className="h-4 w-4 text-primary" />
          {profile.currentStreak}d streak
        </span>
        <span className="text-xs text-muted-foreground">{profile.xpTotal} XP</span>
      </div>
      <span className="flex items-center gap-1 text-xs font-medium text-primary shrink-0">
        Profile <ChevronRight className="h-3.5 w-3.5" />
      </span>
    </Link>
  );
}
