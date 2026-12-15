"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DocumentUpload } from "@/components/medical/document-upload";
import { DocumentPreview } from "@/components/medical/document-preview";
import { ExtractionDraftDialog } from "@/components/doctor/document-extraction/extraction-draft-dialog";
import {
  PatientDocument,
  DocumentReviewStatus,
  DOCUMENT_CATEGORIES,
} from "@/types/patient-document";
import {
  FileText,
  Upload,
  Eye,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileCheck2,
  RefreshCw,
  FolderOpen,
  MessageSquare,
  Stethoscope,
  Loader2,
  Sparkles,
} from "lucide-react";

interface PatientMedicalRecordsProps {
  patientId: string;
  clinicId: string;
}

export function PatientMedicalRecords({ patientId, clinicId }: PatientMedicalRecordsProps) {
  const [documents, setDocuments] = useState<PatientDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | DocumentReviewStatus>("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PatientDocument | null>(null);
  const [extractingDoc, setExtractingDoc] = useState<PatientDocument | null>(null);

  // Review Dialog State
  const [reviewingDoc, setReviewingDoc] = useState<PatientDocument | null>(null);
  const [clinicalNote, setClinicalNote] = useState("");
  const [newReviewStatus, setNewReviewStatus] = useState<"reviewed" | "needs_attention">("reviewed");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const fetchDocuments = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/doctor/patients/${patientId}/documents`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load patient medical records");
      }

      setDocuments(json.documents || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load medical records");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [patientId]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const handleUploadSuccess = (newDoc: PatientDocument) => {
    setDocuments((prev) => [newDoc, ...prev]);
    setUploadOpen(false);
  };

  const handleOpenReview = (doc: PatientDocument) => {
    setReviewingDoc(doc);
    setClinicalNote("");
    setNewReviewStatus(doc.review_status === "needs_attention" ? "needs_attention" : "reviewed");
    setReviewError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingDoc) return;

    if (!clinicalNote.trim()) {
      setReviewError("Please provide a clinical note summarizing your review.");
      return;
    }

    setSubmittingReview(true);
    setReviewError(null);

    try {
      const res = await fetch(`/api/doctor/documents/${reviewingDoc.id}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinical_note: clinicalNote.trim(),
          review_status: newReviewStatus,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to record clinical review");
      }

      // Update local state with the new review and updated review_status
      setDocuments((prev) =>
        prev.map((d) => {
          if (d.id === reviewingDoc.id) {
            return {
              ...d,
              review_status: newReviewStatus,
              reviews: [...(d.reviews || []), json.review],
            };
          }
          return d;
        })
      );

      setReviewingDoc(null);
    } catch (err: any) {
      setReviewError(err?.message || "Failed to submit review");
    } finally {
      setSubmittingReview(false);
    }
  };

  const getCategoryLabel = (category: string) => {
    const found = DOCUMENT_CATEGORIES.find((c) => c.value === category);
    return found ? found.label : category;
  };

  const pendingCount = documents.filter((d) => d.review_status === "pending").length;
  const filteredDocuments = documents.filter((doc) => {
    if (statusFilter === "all") return true;
    return doc.review_status === statusFilter;
  });

  return (
    <Card className="w-full glass-card">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-0 gap-3 pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <Stethoscope className="h-5 w-5 text-teal-400" />
              Patient Medical Records & Diagnostics
            </CardTitle>
            {pendingCount > 0 && (
              <Badge variant="outline" className="border-amber-500/50 bg-amber-500/10 text-amber-400 text-xs">
                {pendingCount} Pending Review
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs">
            Review imaging scans, pathology reports, and attach clinical assessment notes.
          </CardDescription>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchDocuments(true)}
            disabled={loading || refreshing}
            className="text-xs h-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            size="sm"
            onClick={() => setUploadOpen(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white text-xs h-8"
          >
            <Upload className="h-3.5 w-3.5 mr-1.5" />
            Upload Document
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 border-b pb-2">
          <Button
            variant={statusFilter === "all" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setStatusFilter("all")}
            className="text-xs h-7 px-2.5"
          >
            All ({documents.length})
          </Button>
          <Button
            variant={statusFilter === "pending" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setStatusFilter("pending")}
            className="text-xs h-7 px-2.5"
          >
            Pending ({documents.filter((d) => d.review_status === "pending").length})
          </Button>
          <Button
            variant={statusFilter === "reviewed" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setStatusFilter("reviewed")}
            className="text-xs h-7 px-2.5"
          >
            Reviewed ({documents.filter((d) => d.review_status === "reviewed").length})
          </Button>
          <Button
            variant={statusFilter === "needs_attention" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setStatusFilter("needs_attention")}
            className="text-xs h-7 px-2.5"
          >
            Needs Attention ({documents.filter((d) => d.review_status === "needs_attention").length})
          </Button>
        </div>

        {error && (
          <div className="flex items-center gap-2 p-3 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center p-8 text-muted-foreground text-xs">
            <RefreshCw className="h-5 w-5 animate-spin mb-2 text-teal-400" />
            Loading clinical documents...
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg text-center gap-2 bg-muted/5">
            <FolderOpen className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">No records matching selected filter</p>
            <p className="text-xs text-muted-foreground">
              {statusFilter === "all"
                ? "No medical documents have been uploaded for this patient yet."
                : `No documents currently marked as ${statusFilter.replace("_", " ")}.`}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredDocuments.map((doc) => {
              const hasReviews = doc.reviews && doc.reviews.length > 0;
              const latestReview = hasReviews ? doc.reviews![doc.reviews!.length - 1] : null;

              return (
                <div
                  key={doc.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-lg border border-border/40 bg-card/40 hover:bg-muted/10 transition-colors gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-md bg-teal-500/10 border border-teal-500/20 text-teal-400 flex items-center justify-center shrink-0 mt-0.5">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-foreground truncate max-w-sm">
                          {doc.file_name}
                        </span>
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-normal">
                          {getCategoryLabel(doc.document_category)}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                        <span>{(doc.file_size / 1024).toFixed(0)} KB</span>
                        <span>&bull;</span>
                        <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                        {doc.description && (
                          <>
                            <span>&bull;</span>
                            <span className="truncate max-w-sm italic">{doc.description}</span>
                          </>
                        )}
                      </div>

                      {/* Display Clinical Review History */}
                      {latestReview && (
                        <div className="mt-2 p-2 rounded bg-teal-500/10 border border-teal-500/20 text-[11px] text-foreground">
                          <span className="font-semibold text-teal-300">Latest Review: </span>
                          <span>{latestReview.clinical_note}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <Badge
                      variant="outline"
                      className={`text-[10px] capitalize font-medium ${
                        doc.review_status === "reviewed"
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                          : doc.review_status === "needs_attention"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                          : "border-neutral-500/40 bg-neutral-500/10 text-neutral-400"
                      }`}
                    >
                      {doc.review_status === "reviewed" && <CheckCircle2 className="h-3 w-3 mr-1" />}
                      {doc.review_status === "needs_attention" && <AlertCircle className="h-3 w-3 mr-1" />}
                      {doc.review_status === "pending" && <Clock className="h-3 w-3 mr-1" />}
                      {doc.review_status.replace("_", " ")}
                    </Badge>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setExtractingDoc(doc)}
                      className="text-xs h-8 px-2.5 border-teal-500/30 text-teal-300 hover:bg-teal-500/10"
                    >
                      <Sparkles className="h-3.5 w-3.5 mr-1" />
                      Extract Exercises with AI
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenReview(doc)}
                      className="text-xs h-8 px-2.5 border-teal-500/30 text-teal-300 hover:bg-teal-500/10"
                    >
                      <MessageSquare className="h-3.5 w-3.5 mr-1" />
                      Review
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPreviewDoc(doc)}
                      className="text-xs h-8 px-2.5 hover:text-teal-400"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1" />
                      View
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

      {/* Upload Dialog */}
      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Upload Clinical Document</DialogTitle>
            <DialogDescription className="text-xs">
              Upload diagnostic scans, lab results, or physician referral notes for this patient.
            </DialogDescription>
          </DialogHeader>
          <DocumentUpload
            uploadEndpoint={`/api/doctor/patients/${patientId}/documents`}
            onSuccess={handleUploadSuccess}
            onCancel={() => setUploadOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Review Dialog */}
      <Dialog open={Boolean(reviewingDoc)} onOpenChange={(open) => !open && setReviewingDoc(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-teal-400" />
              Clinical Review & Assessment
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record your clinical impression and update the review status for {reviewingDoc?.file_name}.
            </DialogDescription>
          </DialogHeader>

          {reviewingDoc && (
            <form onSubmit={handleSubmitReview} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Review Status</label>
                <Select
                  value={newReviewStatus}
                  onValueChange={(val) => setNewReviewStatus(val as "reviewed" | "needs_attention")}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue placeholder="Select review status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="reviewed" className="text-xs">
                      Reviewed & Cleared (Normal / Expected)
                    </SelectItem>
                    <SelectItem value="needs_attention" className="text-xs">
                      Needs Attention (Clinical Follow-up Required)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Clinical Note *</label>
                <textarea
                  value={clinicalNote}
                  onChange={(e) => setClinicalNote(e.target.value)}
                  placeholder="e.g., MRI shows mild L4-L5 disc protrusion without nerve root impingement. Cleared for core progression."
                  className="w-full min-h-[100px] rounded-md border border-input bg-background p-2.5 text-xs ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  required
                />
              </div>

              {reviewError && (
                <div className="flex items-center gap-2 p-2.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{reviewError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReviewingDoc(null)}
                  disabled={submittingReview}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submittingReview || !clinicalNote.trim()}
                  className="bg-teal-600 hover:bg-teal-700 text-white text-xs"
                >
                  {submittingReview ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Save Clinical Review
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <DocumentPreview
        document={previewDoc}
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
      />

      {/* AI Extraction Draft Dialog */}
      <ExtractionDraftDialog
        document={extractingDoc}
        open={Boolean(extractingDoc)}
        onClose={() => setExtractingDoc(null)}
      />
    </Card>
  );
}
