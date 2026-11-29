"use client";

import { useState } from "react";
import { TreatmentProgram, TreatmentProgramStatus } from "@/types/prescription";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, CheckCircle2, Clock, PauseCircle, PlayCircle, Archive, FileText, Loader2 } from "lucide-react";
import Link from "next/link";

interface PrescriptionListProps {
  programs: TreatmentProgram[];
  patientId: string;
  onProgramUpdated?: () => void;
}

export function PrescriptionList({
  programs,
  patientId,
  onProgramUpdated,
}: PrescriptionListProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStatusChange(programId: string, nextStatus: TreatmentProgramStatus) {
    setUpdatingId(programId);
    setError(null);
    try {
      const res = await fetch(`/api/doctor/prescriptions/${programId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update prescription status");
      }

      if (onProgramUpdated) {
        onProgramUpdated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error updating plan");
    } finally {
      setUpdatingId(null);
    }
  }

  function getStatusBadge(status: TreatmentProgramStatus) {
    switch (status) {
      case "active":
        return (
          <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs">
            Active
          </Badge>
        );
      case "paused":
        return (
          <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-400 text-xs">
            Paused
          </Badge>
        );
      case "completed":
        return (
          <Badge variant="outline" className="border-sky-500/40 bg-sky-500/10 text-sky-400 text-xs">
            Completed
          </Badge>
        );
      case "archived":
        return (
          <Badge variant="outline" className="border-muted bg-muted/40 text-muted-foreground text-xs">
            Archived
          </Badge>
        );
    }
  }

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <div>
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="h-4 w-4 text-teal-400" />
            Treatment Programs
          </CardTitle>
          <CardDescription className="text-xs">
            Active and archived rehabilitation plans authored for this patient.
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" asChild className="text-xs h-8">
          <Link href={`/doctor/prescriptions/new?patientId=${patientId}`}>
            New Plan
          </Link>
        </Button>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {error && (
          <div className="rounded border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {programs.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
            No treatment plans recorded yet. Click &quot;New Plan&quot; to prescribe exercises.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {programs.map((prog) => {
              const isUpdating = updatingId === prog.id;
              return (
                <div
                  key={prog.id}
                  className="rounded-lg border p-4 bg-muted/20 flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b pb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">{prog.title}</span>
                      {getStatusBadge(prog.status)}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Started {new Date(prog.startDate).toLocaleDateString()}
                      </span>
                      {prog.endDate && (
                        <span>• End {new Date(prog.endDate).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>

                  {prog.instructions && (
                    <p className="text-xs text-muted-foreground bg-background/50 p-2 rounded">
                      <strong>Instructions:</strong> {prog.instructions}
                    </p>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-teal-400">Prescribed Exercises:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {prog.exercises.map((ex) => (
                        <div
                          key={ex.id}
                          className="text-xs rounded border bg-background/60 p-2 flex flex-col gap-0.5"
                        >
                          <div className="font-medium text-foreground flex items-center justify-between">
                            <span>{ex.exerciseId}</span>
                            <span className="text-[10px] text-muted-foreground capitalize">
                              {ex.bodySide || "Bilateral"}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {ex.targetSets} sets × {ex.targetRepsPerSet} reps • {ex.targetFrequencyPerWeek}x / week
                          </div>
                          {ex.clinicalNotes && (
                            <div className="text-[10px] text-muted-foreground italic mt-0.5">
                              &quot;{ex.clinicalNotes}&quot;
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Lifecycle Controls */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t">
                    {prog.status === "active" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => handleStatusChange(prog.id, "paused")}
                        className="text-xs h-7 text-amber-400 hover:text-amber-300"
                      >
                        {isUpdating ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <PauseCircle className="h-3.5 w-3.5 mr-1" />}
                        Pause Plan
                      </Button>
                    )}

                    {prog.status === "paused" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => handleStatusChange(prog.id, "active")}
                        className="text-xs h-7 text-emerald-400 hover:text-emerald-300"
                      >
                        {isUpdating ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <PlayCircle className="h-3.5 w-3.5 mr-1" />}
                        Resume Plan
                      </Button>
                    )}

                    {prog.status !== "completed" && prog.status !== "archived" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => handleStatusChange(prog.id, "completed")}
                        className="text-xs h-7 text-sky-400 hover:text-sky-300"
                      >
                        {isUpdating ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
                        Mark Completed
                      </Button>
                    )}

                    {prog.status !== "archived" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => handleStatusChange(prog.id, "archived")}
                        className="text-xs h-7 text-muted-foreground hover:text-destructive"
                      >
                        {isUpdating ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Archive className="h-3.5 w-3.5 mr-1" />}
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
