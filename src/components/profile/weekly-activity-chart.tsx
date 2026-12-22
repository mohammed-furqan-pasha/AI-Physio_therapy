"use client";

import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Point {
  day: string;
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
    points.push({ day: d.toLocaleDateString(undefined, { weekday: "short" }), reps: byDate.get(iso) ?? 0 });
  }
  return points;
}

interface WeeklyActivityChartProps {
  calendarDays?: { date: string; totalReps: number }[] | null;
  loading?: boolean;
}

export function WeeklyActivityChart({ calendarDays, loading }: WeeklyActivityChartProps = {}) {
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

  const data = calendarDays !== undefined ? (calendarDays ? last14Days(calendarDays) : null) : internalData;
  const isLoading = loading ?? !data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Last 14 days</CardTitle>
      </CardHeader>
      <CardContent className="h-56">
        {isLoading || !data ? (
          <div className="h-full w-full animate-pulse rounded-md bg-muted" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={12} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: 8,
                  color: "hsl(var(--foreground))",
                }}
              />
              <Bar dataKey="reps" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}
