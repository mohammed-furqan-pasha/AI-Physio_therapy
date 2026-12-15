"use client";

import { useState, useEffect, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ExerciseConfig } from "@/types/exercise";
import { BodySide } from "@/types/prescription";
import { DocumentExtractionDraft } from "@/types/document-extraction";
import { DocumentExtractionApprovalRecord } from "@/types/document-approval";
import { fetchAllCatalogExercises } from "@/lib/supabase/exercises";
import { FALLBACK_EXERCISES } from "@/config/exercises";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  ShieldCheck,
} from "lucide-react";

interface EditableReviewExercise {
  key: string;
  extractedExerciseId: string | null;
  sourceExerciseName: string;
  aiSuggestedCatalogId: string | null;
  aiConfidence: string;
  aiUncertaintyReason: string | null;
  sourcePage: number | null;
  sourceExcerpt: string | null;
  // Doctor-edited fields
  included: boolean;
  exerciseId: string;
  targetSets: string;
  targetRepsPerSet: string;
  targetFrequencyPerWeek: string;
  restDurationSeconds: string;
  bodySide: string;
  clinicalNotes: string;
}

interface ExtractionApprovalPanelProps {
  extraction: DocumentExtractionDraft;
  documentFileName: string;
}

export function ExtractionApprovalPanel({
  extraction,
  documentFileName,
}: ExtractionApprovalPanelProps) {
  const [catalog, setCatalog] = useState<ExerciseConfig[]>(FALLBACK_EXERCISES);
  const [approvalStatusLoading, setApprovalStatusLoading] = useState(true);
  const [existingApproval, setExistingApproval] =
    useState<DocumentExtractionApprovalRecord | null>(null);

  const [title, setTitle] = useState(
    `Rehab Plan — ${documentFileName.replace(/\.[^.]+$/, "")}`
  );
  const [instructions, setInstructions] = useState(
    extraction.document_summary || ""
  );
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [clinicianConfirmed, setClinicianConfirmed] = useState(false);

  const [items, setItems] = useState<EditableReviewExercise[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAllCatalogExercises()
      .then((list) => {
        if (list && list.length > 0) setCatalog(list);
      })
      .catch(() => {
        // Fallback exercises already loaded
      });
  }, []);

  useEffect(() => {
    setItems(
      extraction.exercises.map((ex, idx) => ({
        key: ex.id || `draft-${idx}`,
        extractedExerciseId: ex.id ?? null,
        sourceExerciseName: ex.source_exercise_name,
        aiSuggestedCatalogId: ex.matched_catalog_exercise_id ?? null,
        aiConfidence: ex.confidence_or_uncertainty,
        aiUncertaintyReason: ex.uncertainty_reason ?? null,
        sourcePage: ex.source_page ?? null,
        sourceExcerpt: ex.source_excerpt ?? null,
        included: Boolean(ex.matched_catalog_exercise_id),
        exerciseId: ex.matched_catalog_exercise_id || "",
        targetSets: ex.target_sets !== null ? String(ex.target_sets) : "",
        targetRepsPerSet:
          ex.target_reps_per_set !== null ? String(ex.target_reps_per_set) : "",
        targetFrequencyPerWeek:
          ex.frequency_per_week !== null ? String(ex.frequency_per_week) : "",
        restDurationSeconds:
          ex.rest_duration_seconds !== null
            ? String(ex.rest_duration_seconds)
            : "60",
        bodySide:
          ex.body_side && ex.body_side !== "ambiguous"
            ? ex.body_side
            : "none",
        clinicalNotes: ex.clinical_notes || "",
      }))
    );
  }, [extraction]);

  useEffect(() => {
    let active = true;
    setApprovalStatusLoading(true);
    fetch(`/api/doctor/extractions/${extraction.id}/approve`)
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.approved && json.approval) {
          setExistingApproval(json.approval);
        } else {
          setExistingApproval(null);
        }
      })
      .catch(() => {
        if (active) setExistingApproval(null);
      })
      .finally(() => {
        if (active) setApprovalStatusLoading(false);
      });

    return () => {
      active = false;
    };
  }, [extraction.id]);

  const updateItem = (
    key: string,
    patch: Partial<EditableReviewExercise>
  ) => {
    setItems((prev) =>
      prev.map((it) => (it.key === key ? { ...it, ...patch } : it))
    );
  };

  const includedItems = items.filter((it) => it.included);
  const incompleteReasons: string[] = [];

  if (!title.trim()) {
    incompleteReasons.push("Program title is required.");
  }
  if (includedItems.length === 0) {
    incompleteReasons.push("Select at least one exercise to include.");
  }
  for (const it of includedItems) {
    if (!it.exerciseId) {
      incompleteReasons.push(
        `"${it.sourceExerciseName}" needs a valid catalog exercise selection.`
      );
    }
    const sets = Number(it.targetSets);
    const reps = Number(it.targetRepsPerSet);
    const freq = Number(it.targetFrequencyPerWeek);
    if (!Number.isInteger(sets) || sets < 1 || sets > 20) {
      incompleteReasons.push(
        `"${it.sourceExerciseName}" needs Sets (1–20).`
      );
    }
    if (!Number.isInteger(reps) || reps < 1 || reps > 100) {
      incompleteReasons.push(
        `"${it.sourceExerciseName}" needs Reps/Set (1–100).`
      );
    }
    if (!Number.isInteger(freq) || freq < 1 || freq > 28) {
      incompleteReasons.push(
        `"${it.sourceExerciseName}" needs Freq/Week (1–28).`
      );
    }
  }
  if (endDate && startDate && endDate < startDate) {
    incompleteReasons.push("End date cannot precede start date.");
  }
  if (!clinicianConfirmed) {
    incompleteReasons.push(
      "Confirm clinical responsibility checkbox before approving."
    );
  }

  const handleApprove = async () => {
    if (submitLockRef.current || submitting || incompleteReasons.length > 0) {
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${extraction.id}-${Date.now()}`;

      const payload = {
        title: title.trim(),
        instructions: instructions.trim() || null,
        startDate,
        endDate: endDate || null,
        reviewNotes: reviewNotes.trim() || null,
        clinicianConfirmed: true,
        idempotencyKey,
        exercises: includedItems.map((it, idx) => ({
          extractedExerciseId: it.extractedExerciseId,
          sourceExerciseName: it.sourceExerciseName,
          exerciseId: it.exerciseId,
          targetSets: Number(it.targetSets),
          targetRepsPerSet: Number(it.targetRepsPerSet),
          targetFrequencyPerWeek: Number(it.targetFrequencyPerWeek),
          restDurationSeconds:
            it.restDurationSeconds.trim() !== ""
              ? Number(it.restDurationSeconds)
              : 60,
          bodySide:
            it.bodySide && it.bodySide !== "none"
              ? (it.bodySide as BodySide)
              : null,
          clinicalNotes: it.clinicalNotes.trim() || null,
          orderIndex: idx,
        })),
      };

      const res = await fetch(
        `/api/doctor/extractions/${extraction.id}/approve`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-idempotency-key": idempotencyKey,
          },
          body: JSON.stringify(payload),
        }
      );

      const json = await res.json();
      if (!res.ok || !json.success || !json.treatmentProgramId) {
        throw new Error(
          json.error || `Approval failed (HTTP ${res.status})`
        );
      }

      setExistingApproval({
        id: json.approvalId,
        extractionId: extraction.id,
        documentId: extraction.document_id,
        clinicId: extraction.clinic_id,
        patientId: extraction.patient_id,
        doctorId: extraction.requested_by,
        treatmentProgramId: json.treatmentProgramId,
        approvalStatus: "approved",
        approvedAt: json.approvedAt || new Date().toISOString(),
        reviewNotes: payload.reviewNotes,
        approvedExercises: [],
      });
    } catch (err: any) {
      setError(err?.message || "Failed to approve prescription");
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  if (approvalStatusLoading) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
        Checking approval status...
      </div>
    );
  }

  if (existingApproval) {
    return (
      <div className="p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 flex flex-col gap-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Clinician-Approved Prescription Created
          </div>
          <Badge
            variant="outline"
            className="text-[10px] border-emerald-500/40 text-emerald-300"
          >
            Approved
          </Badge>
        </div>
        <p className="text-foreground/90">
          This AI extraction draft has been reviewed and converted into an active patient treatment program.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-muted-foreground pt-1 border-t border-emerald-500/20">
          <div>
            <span>Treatment Program ID: </span>
            <code className="text-foreground">{existingApproval.treatmentProgramId}</code>
          </div>
          <div>
            <span>Approved At: </span>
            <span className="text-foreground">
              {new Date(existingApproval.approvedAt).toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 border-t pt-4">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <ClipboardCheck className="h-4 w-4 text-teal-400" />
          Clinician Review & Prescription Approval
        </h4>
        <Badge variant="outline" className="text-[10px] text-teal-300 border-teal-500/30">
          Doctor-Verified Values
        </Badge>
      </div>

      {/* Program-Level Prescription Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border border-border/50 bg-muted/10 text-xs">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label className="text-[11px] font-medium text-muted-foreground">
            Program Title *
          </label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            className="h-8 text-xs"
            placeholder="e.g., Post-Op Shoulder Rehabilitation Plan"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            Start Date *
          </label>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-8 text-xs"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            End Date (Optional)
          </label>
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-8 text-xs"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <label className="text-[11px] font-medium text-muted-foreground">
            Patient Instructions (Optional)
          </label>
          <Input
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="h-8 text-xs"
            placeholder="Overall program precautions or clinician guidance"
          />
        </div>
      </div>

      {/* Editable Exercise Items */}
      <div className="flex flex-col gap-2.5">
        {items.map((item) => (
          <div
            key={item.key}
            className={`p-3 rounded-lg border text-xs flex flex-col gap-2.5 ${
              item.included
                ? "border-teal-500/40 bg-card/50"
                : "border-border/30 bg-muted/5 opacity-75"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={item.included}
                  onChange={(e) =>
                    updateItem(item.key, { included: e.target.checked })
                  }
                  className="h-4 w-4 accent-teal-600"
                />
                <span>Include in Prescription</span>
              </label>

              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-muted-foreground">Original AI Extraction:</span>
                <span className="font-semibold text-foreground">
                  {item.sourceExerciseName}
                </span>
                {item.sourcePage !== null && (
                  <Badge variant="outline" className="text-[10px]">
                    p.{item.sourcePage}
                  </Badge>
                )}
              </div>
            </div>

            {item.sourceExcerpt && (
              <p className="text-[11px] italic text-muted-foreground border-l-2 border-teal-500/30 pl-2">
                &ldquo;{item.sourceExcerpt}&rdquo;
              </p>
            )}

            {item.aiUncertaintyReason && (
              <div className="text-[11px] text-amber-400 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span>{item.aiUncertaintyReason}</span>
              </div>
            )}

            {item.included && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border/30">
                <div className="col-span-2 flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Catalog Exercise *
                  </label>
                  <Select
                    value={item.exerciseId || "unselected"}
                    onValueChange={(val) =>
                      updateItem(item.key, {
                        exerciseId: val === "unselected" ? "" : val,
                      })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Select catalog exercise" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unselected" className="text-xs">
                        -- Select Catalog Exercise --
                      </SelectItem>
                      {catalog.map((cat) => (
                        <SelectItem
                          key={cat.id}
                          value={cat.id}
                          className="text-xs"
                        >
                          {cat.name} ({cat.bodyPart})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Sets (1–20) *
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={item.targetSets}
                    onChange={(e) =>
                      updateItem(item.key, { targetSets: e.target.value })
                    }
                    placeholder="Required"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Reps / Set (1–100) *
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={item.targetRepsPerSet}
                    onChange={(e) =>
                      updateItem(item.key, {
                        targetRepsPerSet: e.target.value,
                      })
                    }
                    placeholder="Required"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Freq / Wk (1–28) *
                  </label>
                  <Input
                    type="number"
                    min={1}
                    max={28}
                    value={item.targetFrequencyPerWeek}
                    onChange={(e) =>
                      updateItem(item.key, {
                        targetFrequencyPerWeek: e.target.value,
                      })
                    }
                    placeholder="Required"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Rest (sec)
                  </label>
                  <Input
                    type="number"
                    min={0}
                    max={600}
                    value={item.restDurationSeconds}
                    onChange={(e) =>
                      updateItem(item.key, {
                        restDurationSeconds: e.target.value,
                      })
                    }
                    className="h-8 text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Body Side
                  </label>
                  <Select
                    value={item.bodySide}
                    onValueChange={(val) =>
                      updateItem(item.key, { bodySide: val })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="Side" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none" className="text-xs">
                        Unspecified
                      </SelectItem>
                      <SelectItem value="left" className="text-xs">
                        Left
                      </SelectItem>
                      <SelectItem value="right" className="text-xs">
                        Right
                      </SelectItem>
                      <SelectItem value="bilateral" className="text-xs">
                        Bilateral
                      </SelectItem>
                      <SelectItem value="unilateral" className="text-xs">
                        Unilateral
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-muted-foreground">
                    Clinical Notes
                  </label>
                  <Input
                    value={item.clinicalNotes}
                    onChange={(e) =>
                      updateItem(item.key, { clinicalNotes: e.target.value })
                    }
                    placeholder="Optional cues"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Review Notes & Explicit Responsibility Confirmation */}
      <div className="flex flex-col gap-2.5 p-3 rounded-lg border border-border/50 bg-muted/10 text-xs">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            Clinician Approval Note (Optional)
          </label>
          <Input
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
            placeholder="e.g., Confirmed dosage against post-op protocol"
            className="h-8 text-xs"
          />
        </div>

        <label className="flex items-start gap-2 cursor-pointer text-[11px] text-foreground pt-1">
          <input
            type="checkbox"
            checked={clinicianConfirmed}
            onChange={(e) => setClinicianConfirmed(e.target.checked)}
            className="h-4 w-4 mt-0.5 accent-teal-600 shrink-0"
          />
          <span>
            I confirm that I have clinically reviewed these extracted exercise suggestions, verified all dosage parameters, and take clinical responsibility for prescribing this treatment program.
          </span>
        </label>
      </div>

      {incompleteReasons.length > 0 && (
        <div className="p-2.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 flex flex-col gap-1">
          <span className="font-semibold flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5" />
            Complete before approval:
          </span>
          <ul className="list-disc list-inside">
            {incompleteReasons.slice(0, 4).map((reason, i) => (
              <li key={i}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-2.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-2 border-t">
        <Button
          type="button"
          size="sm"
          disabled={submitting || incompleteReasons.length > 0}
          onClick={handleApprove}
          className="bg-teal-600 hover:bg-teal-700 text-white text-xs"
        >
          {submitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              Creating Prescription...
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
              Approve & Create Prescription
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
