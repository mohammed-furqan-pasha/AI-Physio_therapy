"use client";

import { useEffect, useState } from "react";
import { CalendarDay } from "@/types/gamification";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const WEEKS_TO_SHOW = 53;
const DAY_MS = 86_400_000;
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 5-step Midnight Clinical blue-to-cyan intensity scale. */
function shadeClass(reps: number, maxReps: number): string {
  if (reps <= 0) return "bg-muted/70 border border-border/40";
  if (maxReps <= 0) return "bg-blue-900/50 dark:bg-blue-950 border border-blue-700/40";
  const ratio = reps / maxReps;
  if (ratio > 0.8) return "bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.45)]";
  if (ratio > 0.5) return "bg-sky-500";
  if (ratio > 0.25) return "bg-blue-600";
  return "bg-blue-500/35 dark:bg-blue-900/70";
}

interface ActivityHeatmapProps {
  calendarDays?: CalendarDay[] | null;
  loading?: boolean;
}

export function ActivityHeatmap({ calendarDays, loading }: ActivityHeatmapProps = {}) {
  const [internalDays, setInternalDays] = useState<CalendarDay[] | null>(null);

  // If calendarDays prop is provided by parent (ProfilePage), use it directly (single fetch consolidation)
  // Otherwise, fallback to self-fetching for isolated usage
  useEffect(() => {
    if (calendarDays !== undefined) return;
    fetch("/api/calendar")
      .then((res) => res.json())
      .then((data) => setInternalDays(data.days ?? []))
      .catch(() => setInternalDays([]));
  }, [calendarDays]);

  const days = calendarDays !== undefined ? calendarDays : internalDays;
  const isLoading = loading ?? !days;

  if (isLoading || !days) {
    return (
      <Card className="bento-glow-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Activity — last 365 days</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-32 animate-pulse rounded-md bg-muted" />
        </CardContent>
      </Card>
    );
  }

  const byDate = new Map(days.map((d) => [d.date, d]));
  const maxReps = Math.max(0, ...days.map((d) => d.totalReps));
  const totalReps365 = days.reduce((sum, d) => sum + d.totalReps, 0);
  const activeDays365 = days.filter((d) => d.totalReps > 0).length;

  // Build a 53-week x 7-day grid ending today, GitHub-style (columns = weeks).
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const todayISO = toISODate(today);
  const totalDays = WEEKS_TO_SHOW * 7;
  const startDate = new Date(today.getTime() - (totalDays - 1) * DAY_MS);
  startDate.setUTCDate(startDate.getUTCDate() - startDate.getUTCDay());

  const weeks: { date: string; reps: number; month: number }[][] = [];
  let cursor = new Date(startDate);

  for (let w = 0; w < WEEKS_TO_SHOW; w++) {
    const week: { date: string; reps: number; month: number }[] = [];
    for (let d = 0; d < 7; d++) {
      const iso = toISODate(cursor);
      const entry = byDate.get(iso);
      week.push({
        date: iso,
        reps: entry?.totalReps ?? 0,
        month: cursor.getUTCMonth(),
      });
      cursor = new Date(cursor.getTime() + DAY_MS);
    }
    weeks.push(week);
  }

  // Determine month label positions along the 53 columns
  const monthLabels: { weekIndex: number; label: string }[] = [];
  let lastMonth = -1;
  weeks.forEach((week, wi) => {
    const firstVisibleDay = week.find((d) => d.date <= todayISO) ?? week[0];
    if (firstVisibleDay.month !== lastMonth) {
      lastMonth = firstVisibleDay.month;
      monthLabels.push({ weekIndex: wi, label: MONTH_NAMES[firstVisibleDay.month] });
    }
  });

  return (
    <Card className="bento-glow-card">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <CardTitle className="text-base">Activity — last 365 days</CardTitle>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-cyan-600 dark:text-cyan-400">
            {activeDays365} active {activeDays365 === 1 ? "day" : "days"} · {totalReps365} reps
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span>Less</span>
          <span className="h-2.5 w-2.5 rounded-[3px] bg-muted/70 border border-border/40" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-blue-500/35 dark:bg-blue-900/70" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-blue-600" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-sky-500" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-cyan-400" />
          <span>More</span>
        </div>
      </CardHeader>

      <CardContent className="pt-1">
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[640px] lg:min-w-0">
            {/* Month labels row */}
            <div className="flex items-center gap-2 mb-1.5">
              <div className="w-7 shrink-0" />
              <div className="grid flex-1 grid-cols-[repeat(53,minmax(0,1fr))] gap-[3px] text-[10px] text-muted-foreground">
                {weeks.map((_, wi) => {
                  const found = monthLabels.find((m) => m.weekIndex === wi);
                  return (
                    <span key={wi} className="truncate leading-none">
                      {found ? found.label : ""}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Day-of-week labels + 53-column grid */}
            <div className="flex items-stretch gap-2">
              <div className="grid w-7 shrink-0 grid-rows-7 gap-[3px] text-[10px] text-muted-foreground">
                <span />
                <span className="flex items-center leading-none">Mon</span>
                <span />
                <span className="flex items-center leading-none">Wed</span>
                <span />
                <span className="flex items-center leading-none">Fri</span>
                <span />
              </div>

              <div className="grid flex-1 grid-cols-[repeat(53,minmax(0,1fr))] gap-[3px]">
                {weeks.map((week, wi) => (
                  <div key={wi} className="grid grid-rows-7 gap-[3px]">
                    {week.map((day) => (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.reps} rep${day.reps === 1 ? "" : "s"}`}
                        className={cn(
                          "aspect-square w-full rounded-[3px] transition-shadow hover:ring-2 hover:ring-sky-400/70",
                          shadeClass(day.reps, maxReps),
                          day.date > todayISO && "invisible"
                        )}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
