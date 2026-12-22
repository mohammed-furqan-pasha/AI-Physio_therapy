"use client";

import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Point {
  day: string;
  fullDate: string;
  reps: number;
}

function last14Days(calendarDays: { date: string; totalReps: number }[]): Point[] {
  const byDate = new Map(calendarDays.map((d) => [d.date, d.totalReps]));
  const points: Point[] = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  for (let i = 13; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    points.push({
      day: d.toLocaleDateString(undefined, { weekday: "short" }),
      fullDate: d.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      reps: byDate.get(iso) ?? 0,
    });
  }
  return points;
}

interface WeeklyActivityChartProps {
  calendarDays?: { date: string; totalReps: number }[] | null;
  loading?: boolean;
}

export function WeeklyActivityChart({
  calendarDays,
  loading,
}: WeeklyActivityChartProps = {}) {
  const [internalData, setInternalData] = useState<Point[] | null>(null);

  // If calendarDays prop is provided by parent (ProfilePage), normalize directly without separate fetch
  // Otherwise, fallback to self-fetching for isolated usage
  useEffect(() => {
    if (calendarDays !== undefined) return;
    fetch("/api/calendar")
      .then((res) => res.json())
      .then((json) => setInternalData(last14Days(json.days ?? [])))
      .catch(() => setInternalData([]));
  }, [calendarDays]);

  const data =
    calendarDays !== undefined
      ? calendarDays
        ? last14Days(calendarDays)
        : null
      : internalData;
  const isLoading = loading ?? !data;

  const totalReps14d = data ? data.reduce((sum, p) => sum + p.reps, 0) : 0;
  const activeDays14d = data ? data.filter((p) => p.reps > 0).length : 0;

  return (
    <Card className="bento-glow-card h-full flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <CardTitle className="text-base">Last 14 days</CardTitle>
        {!isLoading && data && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-blue-600 dark:text-blue-400">
            {totalReps14d} reps · {activeDays14d} active {activeDays14d === 1 ? "day" : "days"}
          </span>
        )}
      </CardHeader>
      <CardContent className="h-60 flex-1 pt-2">
        {isLoading || !data ? (
          <div className="h-full w-full animate-pulse rounded-md bg-muted" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="repsBarGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#60A5FA" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#2563EB" stopOpacity={0.85} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="hsl(var(--border))"
                opacity={0.6}
              />
              <XAxis
                dataKey="day"
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                stroke="hsl(var(--muted-foreground))"
                fontSize={11}
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: "hsl(var(--muted) / 0.35)" }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0]?.payload as Point | undefined;
                  if (!point) return null;
                  return (
                    <div className="rounded-lg border border-border bg-card/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm">
                      <p className="font-medium text-foreground">{point.fullDate}</p>
                      <p className="text-blue-600 dark:text-blue-400 font-semibold tabular-nums mt-0.5">
                        {point.reps} {point.reps === 1 ? "rep" : "reps"}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="reps"
                fill="url(#repsBarGradient)"
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
