"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { FALLBACK_EXERCISES } from "@/config/exercises";
import { CreatePrescriptionPayload, CreateProgramExerciseInput, BodySide } from "@/types/prescription";
import { DoctorPatientSummary } from "@/types/clinic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertCircle, CheckCircle2, ChevronLeft, Loader2, Plus, Stethoscope, Trash2 } from "lucide-react";
import Link from "next/link";

interface PrescriptionBuilderProps {
  initialPatientId?: string;
  assignedPatients: DoctorPatientSummary[];
}

interface FormExerciseItem extends CreateProgramExerciseInput {
  tempId: string;
}

export function PrescriptionBuilder({
  initialPatientId,
  assignedPatients,
}: PrescriptionBuilderProps) {
  const router = useRouter();

  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    initialPatientId || (assignedPatients[0]?.patientId ?? "")
  );
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [exercises, setExercises] = useState<FormExerciseItem[]>([
    {
      tempId: "ex-1",
      exerciseId: FALLBACK_EXERCISES[0]?.id || "bicep-curl",
      targetSets: 3,
      targetRepsPerSet: 10,
      targetFrequencyPerWeek: 3,
      bodySide: "bilateral",
      restDurationSeconds: 60,
      clinicalNotes: "",
      orderIndex: 0,
    },
  ]);

  const [saving, setSaving] = useState(false);
  const isSubmittingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Keep selected patient in sync if initialPatientId arrives
  useEffect(() => {
    if (initialPatientId) {
      setSelectedPatientId(initialPatientId);
    }
  }, [initialPatientId]);

  function handleAddExercise() {
    setExercises((prev) => [
      ...prev,
      {
        tempId: `ex-${Date.now()}`,
        exerciseId: FALLBACK_EXERCISES[0]?.id || "bicep-curl",
        targetSets: 3,
        targetRepsPerSet: 10,
        targetFrequencyPerWeek: 3,
        bodySide: "bilateral",
        restDurationSeconds: 60,
        clinicalNotes: "",
        orderIndex: prev.length,
      },
    ]);
  }

  function handleRemoveExercise(tempId: string) {
    if (exercises.length <= 1) {
      setError("At least one exercise is required in the prescription.");
      return;
    }
    setError(null);
    setExercises((prev) => prev.filter((item) => item.tempId !== tempId));
  }

  function handleUpdateExercise(tempId: string, updates: Partial<FormExerciseItem>) {
    setExercises((prev) =>
      prev.map((item) => (item.tempId === tempId ? { ...item, ...updates } : item))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingRef.current || saving) return;

    setError(null);
    setSuccessMessage(null);

    if (!selectedPatientId) {
      setError("Please select an assigned patient.");
      return;
    }

    if (!title.trim()) {
      setError("Please provide a title for this treatment plan.");
      return;
    }

    if (exercises.length === 0) {
      setError("At least one exercise must be prescribed.");
      return;
    }

    for (let i = 0; i < exercises.length; i++) {
      const ex = exercises[i];
      if (ex.targetSets <= 0 || ex.targetRepsPerSet <= 0 || ex.targetFrequencyPerWeek <= 0) {
        setError(`Exercise #${i + 1} has invalid target numbers (all targets must be >= 1).`);
        return;
      }
    }

    isSubmittingRef.current = true;
    setSaving(true);

    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const payload: CreatePrescriptionPayload & { idempotencyKey?: string } = {
      patientId: selectedPatientId,
      title: title.trim(),
      instructions: instructions.trim() || null,
      startDate: startDate || new Date().toISOString().slice(0, 10),
      endDate: endDate || null,
      idempotencyKey,
      exercises: exercises.map((item, idx) => ({
        exerciseId: item.exerciseId,
        targetSets: Number(item.targetSets),
        targetRepsPerSet: Number(item.targetRepsPerSet),
        targetFrequencyPerWeek: Number(item.targetFrequencyPerWeek),
        bodySide: item.bodySide,
        restDurationSeconds: Number(item.restDurationSeconds) || 60,
        clinicalNotes: item.clinicalNotes?.trim() || undefined,
        orderIndex: idx,
      })),
    };

    try {
      const res = await fetch("/api/doctor/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || "Failed to create prescription");
      }

      setSuccessMessage("Prescription successfully created and authorized for patient!");
      setTimeout(() => {
        router.push(`/doctor/patients/${selectedPatientId}`);
      }, 1200);
    } catch (err) {
      isSubmittingRef.current = false;
      setSaving(false);
      setError(err instanceof Error ? err.message : "Error creating prescription");
    }
  }

  const selectedPatient = assignedPatients.find((p) => p.patientId === selectedPatientId);

  return (
    <div className="w-full max-w-3xl flex flex-col gap-6">
      {/* Back button */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild>
          <Link href={selectedPatientId ? `/doctor/patients/${selectedPatientId}` : "/dashboard"}>
            <ChevronLeft className="mr-1 h-4 w-4" />
            Back to {selectedPatient ? "Patient Detail" : "Dashboard"}
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-teal-400">
            <Stethoscope className="h-5 w-5" />
            <CardTitle className="text-xl">Prescribe Rehabilitation Plan</CardTitle>
          </div>
          <CardDescription>
            Author and assign clinical exercise parameters for an active patient under your care.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            {/* Patient Selector */}
            <div className="flex flex-col gap-2">
              <label htmlFor="patientSelect" className="text-xs font-medium text-foreground">Select Assigned Patient</label>
              {assignedPatients.length === 0 ? (
                <div className="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                  No active patients assigned to your care team yet. Please issue an activation code first.
                </div>
              ) : (
                <Select
                  value={selectedPatientId}
                  onValueChange={setSelectedPatientId}
                  disabled={saving}
                >
                  <SelectTrigger id="patientSelect" className="w-full">
                    <SelectValue placeholder="Choose a patient..." />
                  </SelectTrigger>
                  <SelectContent>
                    {assignedPatients.map((p) => (
                      <SelectItem key={p.patientId} value={p.patientId}>
                        {p.fullName || `Patient #${p.patientId.slice(0, 8)}`} ({p.patientId.slice(0, 8)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* Plan Title */}
            <div className="flex flex-col gap-2">
              <label htmlFor="planTitle" className="text-xs font-medium text-foreground">Plan Title</label>
              <Input
                id="planTitle"
                placeholder="e.g. Rotator Cuff Stabilization Protocol"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={saving}
                required
              />
            </div>

            {/* Clinical Instructions */}
            <div className="flex flex-col gap-2">
              <label htmlFor="clinicalInstructions" className="text-xs font-medium text-foreground">Clinical Instructions / Directives</label>
              <textarea
                id="clinicalInstructions"
                rows={3}
                placeholder="Instructions on pacing, warm-up, symptom monitoring, or pause thresholds..."
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                disabled={saving}
                className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            {/* Date Range */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="startDate" className="text-xs font-medium text-foreground">Start Date</label>
                <Input
                  id="startDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={saving}
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="endDate" className="text-xs font-medium text-foreground">Target End Date (Optional)</label>
                <Input
                  id="endDate"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  disabled={saving}
                />
              </div>
            </div>

            {/* Prescribed Exercises Section */}
            <div className="flex flex-col gap-4 border-t pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">Prescribed Exercises</h3>
                  <p className="text-xs text-muted-foreground">
                    Assign movement targets recognized by the computer-vision tracking engine.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddExercise}
                  disabled={saving}
                  className="text-xs"
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Add Exercise
                </Button>
              </div>

              <div className="flex flex-col gap-4">
                {exercises.map((item, index) => (
                  <div
                    key={item.tempId}
                    className="flex flex-col gap-3 rounded-lg border p-4 bg-muted/20 relative"
                  >
                    <div className="flex items-center justify-between border-b pb-2">
                      <span className="text-xs font-semibold text-teal-400">
                        Exercise #{index + 1}
                      </span>
                      {exercises.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveExercise(item.tempId)}
                          disabled={saving}
                          className="h-7 px-2 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <label className="text-xs font-medium text-foreground">Catalog Movement</label>
                        <Select
                          value={item.exerciseId}
                          onValueChange={(val) =>
                            handleUpdateExercise(item.tempId, { exerciseId: val })
                          }
                          disabled={saving}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FALLBACK_EXERCISES.map((ex) => (
                              <SelectItem key={ex.id} value={ex.id}>
                                {ex.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-foreground">Target Sets</label>
                        <Input
                          type="number"
                          min={1}
                          max={20}
                          value={item.targetSets}
                          onChange={(e) =>
                            handleUpdateExercise(item.tempId, {
                              targetSets: Math.max(1, parseInt(e.target.value) || 1),
                            })
                          }
                          disabled={saving}
                          className="h-9 text-xs"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-foreground">Reps per Set</label>
                        <Input
                          type="number"
                          min={1}
                          max={100}
                          value={item.targetRepsPerSet}
                          onChange={(e) =>
                            handleUpdateExercise(item.tempId, {
                              targetRepsPerSet: Math.max(1, parseInt(e.target.value) || 1),
                            })
                          }
                          disabled={saving}
                          className="h-9 text-xs"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-foreground">Frequency (sessions / week)</label>
                        <Input
                          type="number"
                          min={1}
                          max={28}
                          value={item.targetFrequencyPerWeek}
                          onChange={(e) =>
                            handleUpdateExercise(item.tempId, {
                              targetFrequencyPerWeek: Math.max(1, parseInt(e.target.value) || 1),
                            })
                          }
                          disabled={saving}
                          className="h-9 text-xs"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-foreground">Body Side</label>
                        <Select
                          value={item.bodySide || "bilateral"}
                          onValueChange={(val: string) =>
                            handleUpdateExercise(item.tempId, { bodySide: val as BodySide })
                          }
                          disabled={saving}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bilateral">Bilateral (Both)</SelectItem>
                            <SelectItem value="left">Left Side</SelectItem>
                            <SelectItem value="right">Right Side</SelectItem>
                            <SelectItem value="unilateral">Unilateral</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <label className="text-xs font-medium text-foreground">Exercise Clinical Notes</label>
                        <Input
                          placeholder="e.g. Focus on eccentric control, stop if pain > 4"
                          value={item.clinicalNotes || ""}
                          onChange={(e) =>
                            handleUpdateExercise(item.tempId, { clinicalNotes: e.target.value })
                          }
                          disabled={saving}
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Error or Success Alerts */}
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* Submit Action */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t">
              <Button
                type="button"
                variant="ghost"
                onClick={() => router.back()}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving || assignedPatients.length === 0}
                className="bg-teal-600 hover:bg-teal-700 text-white min-w-36"
              >
                {saving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Authorizing...
                  </>
                ) : (
                  "Issue Prescription"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
