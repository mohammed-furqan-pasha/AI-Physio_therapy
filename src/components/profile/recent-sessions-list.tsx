import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RecentSessionEntry } from "@/types/profile-stats";
import { Activity, AlertTriangle, CheckCircle2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function painBadgeClass(painLevel: number): string {
  if (painLevel <= 3) {
    return "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
  }
  if (painLevel <= 6) {
    return "border-amber-500/30 bg-amber-500/15 text-amber-600 dark:text-amber-400";
  }
  return "border-rose-500/30 bg-rose-500/15 text-rose-600 dark:text-rose-400";
}

export function RecentSessionsList({ sessions }: { sessions: RecentSessionEntry[] }) {
  if (sessions.length === 0) return null;

  return (
    <Card className="bento-glow-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Recent sessions</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5">
        {sessions.map((s) => (
          <div
            key={s.id}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/35 hover:bg-muted/60 p-3 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-500/25 bg-blue-500/15 text-blue-600 dark:text-blue-400">
                <Activity className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">
                  {s.exerciseName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(s.completedAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span className="inline-flex items-center rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-0.5 font-medium text-blue-600 dark:text-blue-400">
                {s.totalReps} reps
              </span>

              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                <Zap className="h-3 w-3" /> +{s.xpEarned}
              </span>

              {s.painLevel !== null && (
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium",
                    painBadgeClass(s.painLevel)
                  )}
                >
                  Pain {s.painLevel}/10
                </span>
              )}

              {s.paceCategory && (
                <span className="inline-flex items-center rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 font-medium capitalize text-indigo-600 dark:text-indigo-400">
                  {s.paceCategory}
                </span>
              )}

              {s.formWarningCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3 w-3" />
                  {s.formWarningCount}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  Clean form
                </span>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
