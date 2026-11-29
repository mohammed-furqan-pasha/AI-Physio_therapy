"use client";

import { AdherenceMetrics, PatientSessionHistoryItem } from "@/types/prescription";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, AlertTriangle, Calendar, CheckCircle2, Clock, Flame, HeartPulse, TrendingDown, TrendingUp, Minus } from "lucide-react";

interface PatientProgressProps {
  adherence: AdherenceMetrics | null;
  sessions: PatientSessionHistoryItem[];
}

export function PatientProgress({ adherence, sessions }: PatientProgressProps) {
  function renderPainTrendBadge(trend: string) {
    switch (trend) {
      case "improving":
        return (
          <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs flex items-center gap-1">
            <TrendingDown className="h-3 w-3" />
            Pain Improving
          </Badge>
        );
      case "worsening":
        return (
          <Badge variant="outline" className="border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs flex items-center gap-1">
            <TrendingUp className="h-3 w-3" />
            Pain Escalating
          </Badge>
        );
      case "stable":
        return (
          <Badge variant="outline" className="border-sky-500/40 bg-sky-500/10 text-sky-400 text-xs flex items-center gap-1">
            <Minus className="h-3 w-3" />
            Pain Stable
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="border-muted bg-muted/30 text-muted-foreground text-xs">
            Baseline In Progress
          </Badge>
        );
    }
  }

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Adherence & Analytics Summary Cards */}
      {adherence ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
          <Card>
            <CardHeader className="p-4 pb-2">
              <CardDescription className="text-xs">Schedule Adherence</CardDescription>
              <CardTitle className="text-2xl font-bold text-teal-400">
                {adherence.adherencePercentage}%
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
              {adherence.completedSessionsInWindow} of {adherence.scheduledWeeklySessions} scheduled sessions completed ({adherence.windowDays}d window).
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 pb-2">
              <CardDescription className="text-xs">Weekly Repetition Volume</CardDescription>
              <CardTitle className="text-2xl font-bold text-foreground">
                {adherence.actualWeeklyVolumeReps} <span className="text-xs font-normal text-muted-foreground">/ {adherence.targetWeeklyVolumeReps} reps</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
              {adherence.volumePercentage}% of prescribed repetition volume achieved.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between">
                <CardDescription className="text-xs">Pain Progression</CardDescription>
                {renderPainTrendBadge(adherence.painTrend)}
              </div>
              <CardTitle className="text-2xl font-bold text-foreground">
                {adherence.averagePainScore !== null ? `${adherence.averagePainScore} / 10` : "—"}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
              Average patient-reported pain score during rehabilitation.
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="p-4 pb-2">
              <CardDescription className="text-xs">Form Quality Alerts</CardDescription>
              <CardTitle className="text-2xl font-bold text-amber-400">
                {adherence.totalFormWarnings}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-0 text-xs text-muted-foreground">
              Movement compensations flagged by pose tracking engine.
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="p-6 text-center text-xs text-muted-foreground">
            No active prescription plan assigned. Progress and adherence analytics will calculate once a prescription is active.
          </CardContent>
        </Card>
      )}

      {/* Mixed-Frequency Exercise Adherence Breakdown */}
      {adherence && adherence.perExerciseAdherence && adherence.perExerciseAdherence.length > 0 && (
        <Card className="w-full">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-semibold text-foreground">
              Prescribed Movement Adherence Breakdown
            </CardTitle>
            <CardDescription className="text-xs">
              Target weekly frequency compliance and volume evaluated per prescribed exercise without cross-exercise compensation.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {adherence.perExerciseAdherence.map((item) => (
                <div key={item.exerciseId} className="rounded-lg border p-3 bg-muted/20 flex flex-col gap-1 text-xs">
                  <div className="flex items-center justify-between font-semibold text-foreground">
                    <span className="capitalize">{item.exerciseName || item.exerciseId.replace(/-/g, " ")}</span>
                    <Badge variant="outline" className="text-[10px] border-teal-500/40 text-teal-300">
                      {item.adherencePercentage}%
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Frequency: <strong className="text-foreground">{item.completedOccurrences}</strong> of {item.targetFrequencyPerWeek} sessions / wk
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Volume: <strong className="text-foreground">{item.actualWeeklyVolumeReps}</strong> / {item.targetWeeklyVolumeReps} reps
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Completed Sessions Log */}
      <Card className="w-full">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-teal-400" />
                Session Telemetry History
              </CardTitle>
              <CardDescription className="text-xs">
                Actual verified exercise sessions performed by this patient.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-xs">
              {sessions.length} Recorded Session{sessions.length === 1 ? "" : "s"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent>
          {sessions.length === 0 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
              No exercise sessions completed yet by this patient.
            </div>
          ) : (
            <div className="divide-y rounded-md border text-xs">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-muted/20 transition-colors"
                >
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">
                        {session.exerciseName}
                      </span>
                      {session.programId ? (
                        <Badge variant="outline" className="border-teal-500/30 bg-teal-500/10 text-teal-300 text-[10px]">
                          Prescription Linked
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-muted text-muted-foreground text-[10px]">
                          Historical
                        </Badge>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {new Date(session.completedAt).toLocaleString()}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
                    <div className="flex items-center gap-1" title="Completed Repetitions">
                      <Flame className="h-3.5 w-3.5 text-teal-400" />
                      <strong className="text-foreground">{session.totalReps}</strong> reps
                      {session.setCount > 1 && <span>({session.setCount} sets)</span>}
                    </div>

                    <div className="flex items-center gap-1" title="Duration">
                      <Clock className="h-3.5 w-3.5" />
                      <span>{Math.round(session.durationSeconds / 60)}m {session.durationSeconds % 60}s</span>
                    </div>

                    <div className="flex items-center gap-1" title="Patient Pain Score">
                      <HeartPulse className="h-3.5 w-3.5 text-rose-400" />
                      <span>Pain: <strong className="text-foreground">{session.painLevel}</strong>/10</span>
                    </div>

                    {session.formWarningsCount > 0 ? (
                      <div className="flex items-center gap-1 text-amber-400" title="Form Warnings">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>{session.formWarningsCount} warning{session.formWarningsCount === 1 ? "" : "s"}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Clean Form</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
