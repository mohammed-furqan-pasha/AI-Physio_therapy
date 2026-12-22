import { Card, CardContent } from "@/components/ui/card";
import { ProfileFullStats } from "@/types/profile-stats";
import { Activity, Clock, HeartPulse, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function getPainAccent(avgPain: number | null) {
  if (avgPain === null) {
    return {
      badge: "bg-muted text-muted-foreground border-border",
      tint: "from-muted/30 to-transparent",
    };
  }
  if (avgPain <= 3) {
    return {
      badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
      tint: "from-emerald-500/10 to-transparent",
    };
  }
  if (avgPain <= 6) {
    return {
      badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25",
      tint: "from-amber-500/10 to-transparent",
    };
  }
  return {
    badge: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/25",
    tint: "from-rose-500/10 to-transparent",
  };
}

export function StatsGrid({ stats }: { stats: ProfileFullStats }) {
  const painAccent = getPainAccent(stats.avgPainLevel);

  const items = [
    {
      icon: Activity,
      value: stats.totalSessions.toString(),
      label: "Total sessions",
      badgeClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/25",
      tintClass: "from-blue-500/10 to-transparent",
    },
    {
      icon: Repeat,
      value: stats.totalReps.toString(),
      label: "Total reps",
      badgeClass: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/25",
      tintClass: "from-cyan-500/10 to-transparent",
    },
    {
      icon: Clock,
      value: formatDuration(stats.totalDurationSeconds),
      label: "Time practiced",
      badgeClass: "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/25",
      tintClass: "from-violet-500/10 to-transparent",
    },
    {
      icon: HeartPulse,
      value: stats.avgPainLevel !== null ? stats.avgPainLevel.toFixed(1) : "—",
      label: "Avg pain (0-10)",
      badgeClass: painAccent.badge,
      tintClass: painAccent.tint,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label} className="bento-glow-card overflow-hidden">
          <CardContent
            className={cn(
              "flex flex-col items-start gap-2.5 p-4 bg-gradient-to-br",
              item.tintClass
            )}
          >
            <div
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-lg border",
                item.badgeClass
              )}
            >
              <item.icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-bold tabular-nums tracking-tight text-foreground">
                {item.value}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{item.label}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
