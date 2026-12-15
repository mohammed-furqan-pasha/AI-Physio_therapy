"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PatientDocument } from "@/types/patient-document";
import { ExtractionApprovalPanel } from "@/components/doctor/document-extraction/extraction-approval-panel";
import {
  DocumentExtractionDraft,
  ExtractedExerciseDraftItem,
} from "@/types/document-extraction";
import {
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileText,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

interface ExtractionDraftDialogProps {
  document: PatientDocument | null;
  open: boolean;
  onClose: () => void;
}

function formatNullableMetric(value: number | null, suffix = ""): string {
  if (value === null || value === undefined) return "Not specified";
  return `${value}${suffix}`;
}

function ExerciseDraftRow({ item }: { item: ExtractedExerciseDraftItem }) {
  return (
    <div className="p-3 rounded-lg border border-border/50 bg-card/40 flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-foreground">
              {item.source_exercise_name}
            </span>
            <Badge
              variant="outline"
              className={`text-[10px] capitalize ${
                item.match_status === "matched"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                  : item.match_status === "ambiguous"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                  : "border-neutral-500/40 bg-neutral-500/10 text-neutral-400"
              }`}
            >
              {item.match_status === "matched" && item.matched_catalog_exercise_name
                ? `Matched: ${item.matched_catalog_exercise_name}`
                : item.match_status === "ambiguous"
                ? "Ambiguous Catalog Match"
                : "No Catalog Match"}
            </Badge>
            <Badge
              variant="outline"
              className={`text-[10px] capitalize ${
                item.confidence_or_uncertainty === "explicit"
                  ? "border-teal-500/40 bg-teal-500/10 text-teal-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-400"
              }`}
            >
              {item.confidence_or_uncertainty}
            </Badge>
          </div>
          {item.requires_manual_review && (
            <span className="text-[11px] text-amber-400 flex items-center gap-1 mt-0.5">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              Requires clinician review before prescribing
              {item.uncertainty_reason ? ` — ${item.uncertainty_reason}` : ""}
            </span>
          )}
        </div>
      </div>

      {/* Extracted Dosage Parameters (never invented when null) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px] border-t border-border/30">
        <div>
          <span className="text-muted-foreground">Sets: </span>
          <span className={item.target_sets === null ? "italic text-muted-foreground" : "font-medium text-foreground"}>
            {formatNullableMetric(item.target_sets)}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Reps / Set: </span>
          <span className={item.target_reps_per_set === null ? "italic text-muted-foreground" : "font-medium text-foreground"}>
            {formatNullableMetric(item.target_reps_per_set)}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Freq / Week: </span>
          <span className={item.frequency_per_week === null ? "italic text-muted-foreground" : "font-medium text-foreground"}>
            {formatNullableMetric(item.frequency_per_week, "x/wk")}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Body Side: </span>
          <span className={!item.body_side ? "italic text-muted-foreground" : "font-medium capitalize text-foreground"}>
            {item.body_side || "Not specified"}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Duration: </span>
          <span className={item.duration_seconds === null ? "italic text-muted-foreground" : "font-medium text-foreground"}>
            {formatNullableMetric(item.duration_seconds, "s")}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">Rest: </span>
          <span className={item.rest_duration_seconds === null ? "italic text-muted-foreground" : "font-medium text-foreground"}>
            {formatNullableMetric(item.rest_duration_seconds, "s")}
          </span>
        </div>
      </div>

      {item.clinical_notes && (
        <div className="text-[11px] text-foreground bg-muted/20 p-2 rounded">
          <span className="font-medium text-muted-foreground">Notes: </span>
          {item.clinical_notes}
        </div>
      )}

      {(item.source_page !== null || item.source_excerpt) && (
        <div className="text-[11px] text-muted-foreground border-t border-border/30 pt-1.5 flex flex-col gap-0.5">
          <span className="font-medium text-teal-300">
            Source Evidence{item.source_page !== null ? ` (Page ${item.source_page})` : ""}:
          </span>
          {item.source_excerpt && (
            <blockquote className="italic border-l-2 border-teal-500/40 pl-2 text-foreground/90">
              &ldquo;{item.source_excerpt}&rdquo;
            </blockquote>
          )}
        </div>
      )}
    </div>
  );
}

export function ExtractionDraftDialog({
  document,
  open,
  onClose,
}: ExtractionDraftDialogProps) {
  const [extractions, setExtractions] = useState<DocumentExtractionDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const loadExistingExtractions = useCallback(async (docId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/doctor/documents/${docId}/extract`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load saved AI extraction drafts");
      }
      setExtractions(json.extractions || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load AI extraction drafts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !document) {
      setExtractions([]);
      setError(null);
      return;
    }
    loadExistingExtractions(document.id);
  }, [open, document, loadExistingExtractions]);

  const handleRunExtraction = async () => {
    if (!document || inFlightRef.current || extracting) return;
    inFlightRef.current = true;
    setExtracting(true);
    setError(null);

    try {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${document.id}-${Date.now()}`;

      const res = await fetch(`/api/doctor/documents/${document.id}/extract`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-idempotency-key": idempotencyKey,
        },
        body: JSON.stringify({ idempotencyKey }),
      });

      const json = await res.json();
      if (!res.ok || !json.success || !json.extraction) {
        throw new Error(json.error || `AI extraction failed (HTTP ${res.status})`);
      }

      setExtractions((prev) => {
        const filtered = prev.filter((e) => e.id !== json.extraction.id);
        return [json.extraction, ...filtered];
      });
    } catch (err: any) {
      setError(err?.message || "Failed to extract exercises from document");
    } finally {
      setExtracting(false);
      inFlightRef.current = false;
    }
  };

  if (!document) return null;

  const latestExtraction = extractions[0] || null;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-6 flex flex-col gap-4">
        <DialogHeader className="border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-md bg-teal-500/20 text-teal-400 flex items-center justify-center">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold flex items-center gap-2">
                  AI Rehabilitation Exercise Extraction
                  <Badge variant="outline" className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-300">
                    AI-Generated Draft (Unapproved)
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                  <FileText className="h-3 w-3" />
                  {document.file_name}
                </DialogDescription>
              </div>
            </div>

            <Button
              size="sm"
              onClick={handleRunExtraction}
              disabled={extracting || loading}
              className="bg-teal-600 hover:bg-teal-700 text-white text-xs h-8"
            >
              {extracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  Extracting...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  {latestExtraction ? "Re-run AI Extraction" : "Extract Exercises with AI"}
                </>
              )}
            </Button>
          </div>
        </DialogHeader>

        <div className="p-2.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>
            <strong>Draft Only:</strong> Extracted exercises are unapproved AI drafts for clinician inspection. No active patient prescription is created or modified here.
          </span>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 text-muted-foreground text-xs gap-2">
            <RefreshCw className="h-5 w-5 animate-spin text-teal-400" />
            <span>Loading extraction history...</span>
          </div>
        ) : !latestExtraction ? (
          <div className="flex flex-col items-center justify-center py-10 border border-dashed rounded-lg text-center gap-2 bg-muted/5">
            <Sparkles className="h-8 w-8 text-teal-400" />
            <p className="text-sm font-medium text-foreground">No AI Extraction Drafts Yet</p>
            <p className="text-xs text-muted-foreground max-w-md">
              Click &ldquo;Extract Exercises with AI&rdquo; to analyze this document and draft structured exercise targets with source evidence.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Latest Extraction Metadata */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b pb-2">
              <div className="flex items-center gap-2">
                <Badge
                  variant="outline"
                  className={`text-[10px] capitalize ${
                    latestExtraction.extraction_status === "completed"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : latestExtraction.extraction_status === "failed"
                      ? "border-destructive/40 bg-destructive/10 text-destructive"
                      : "border-teal-500/40 bg-teal-500/10 text-teal-300"
                  }`}
                >
                  {latestExtraction.extraction_status === "completed" && (
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                  )}
                  {latestExtraction.extraction_status}
                </Badge>
                <span className="text-muted-foreground">
                  Model: <code className="text-foreground">{latestExtraction.model}</code>
                </span>
              </div>
              <span className="text-muted-foreground">
                {new Date(latestExtraction.created_at).toLocaleString()}
              </span>
            </div>

            {latestExtraction.extraction_status === "failed" && latestExtraction.error_message && (
              <div className="p-3 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                <strong>Extraction Failed ({latestExtraction.error_code || "ERROR"}):</strong>{" "}
                {latestExtraction.error_message}
              </div>
            )}

            {latestExtraction.document_summary && (
              <div className="p-2.5 rounded-md bg-muted/20 border border-border/40 text-xs">
                <span className="font-semibold text-foreground">Document Summary: </span>
                <span className="text-muted-foreground">{latestExtraction.document_summary}</span>
              </div>
            )}

            {latestExtraction.validation_warnings.length > 0 && (
              <div className="p-2.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-xs flex flex-col gap-1">
                <span className="font-semibold text-amber-300">Validation Warnings:</span>
                <ul className="list-disc list-inside text-[11px] text-amber-200">
                  {latestExtraction.validation_warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {latestExtraction.extraction_status === "completed" && (
              <div className="flex flex-col gap-2.5">
                <h4 className="text-xs font-semibold text-foreground">
                  Extracted Exercise Drafts ({latestExtraction.exercises.length})
                </h4>
                {latestExtraction.exercises.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic p-4 border rounded-md text-center">
                    No explicit rehabilitation exercises were found in this document.
                  </p>
                ) : (
                  <>
                    {latestExtraction.exercises.map((item, idx) => (
                      <ExerciseDraftRow key={item.id || idx} item={item} />
                    ))}
                    <ExtractionApprovalPanel
                      extraction={latestExtraction}
                      documentFileName={document.file_name}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
