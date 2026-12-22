"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { DocumentUpload } from "@/components/medical/document-upload";
import { DocumentPreview } from "@/components/medical/document-preview";
import {
  PatientDocument,
  DOCUMENT_CATEGORIES,
} from "@/types/patient-document";
import {
  FileText,
  Upload,
  Eye,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileCheck2,
  RefreshCw,
  FolderOpen,
} from "lucide-react";

let inFlightDocumentsFetch: Promise<PatientDocument[]> | null = null;

async function fetchPatientDocumentsDeduped(forceRefresh = false): Promise<PatientDocument[]> {
  if (forceRefresh) {
    inFlightDocumentsFetch = null;
  } else if (inFlightDocumentsFetch) {
    return inFlightDocumentsFetch;
  }

  const requestPromise = (async () => {
    const res = await fetch("/api/patient/documents");
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || "Failed to load medical records");
    }
    return (json.documents || []) as PatientDocument[];
  })().finally(() => {
    inFlightDocumentsFetch = null;
  });

  inFlightDocumentsFetch = requestPromise;
  return requestPromise;
}

export function MedicalRecords() {
  const [documents, setDocuments] = useState<PatientDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<PatientDocument | null>(null);

  const fetchDocuments = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const docs = await fetchPatientDocumentsDeduped(isRefresh);
      setDocuments(docs);
    } catch (err: any) {
      setError(err?.message || "Failed to load medical records");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const handleUploadSuccess = (newDoc: PatientDocument) => {
    setDocuments((prev) => [newDoc, ...prev]);
    setUploadOpen(false);
  };

  const getCategoryLabel = (category: string) => {
    const found = DOCUMENT_CATEGORIES.find((c) => c.value === category);
    return found ? found.label : category;
  };

  return (
    <Card className="w-full bento-glow-card">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <FileCheck2 className="h-5 w-5 text-primary" />
            Medical Records & Diagnostics
          </CardTitle>
          <CardDescription className="text-xs">
            Securely uploaded medical documentation and physician reviews.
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
            className="text-xs h-9"
          >
            <Upload className="h-3.5 w-3.5 mr-1.5" />
            Upload Record
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center p-8 text-muted-foreground text-xs">
            <RefreshCw className="h-5 w-5 animate-spin mb-2 text-primary" />
            Loading medical records...
          </div>
        ) : documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-lg text-center gap-3 bg-muted/5">
            <div className="h-10 w-10 rounded-full bg-primary/15 text-primary flex items-center justify-center">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">No medical records uploaded yet</p>
              <p className="text-xs text-muted-foreground mt-0.5 max-w-sm">
                Upload your MRI scans, X-rays, discharge summaries, or physician notes for your clinician to review.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setUploadOpen(true)}
              className="text-xs mt-1"
            >
              <Upload className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Upload First Medical Record
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {documents.map((doc) => {
              const hasReviews = doc.reviews && doc.reviews.length > 0;
              const latestReview = hasReviews ? doc.reviews![doc.reviews!.length - 1] : null;

              return (
                <div
                  key={doc.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-lg border border-border/40 bg-card/40 hover:bg-muted/10 transition-colors gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-md bg-primary/15 border border-primary/25 text-primary flex items-center justify-center shrink-0 mt-0.5">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-foreground truncate max-w-xs">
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
                            <span className="truncate max-w-xs italic">{doc.description}</span>
                          </>
                        )}
                      </div>

                      {/* Doctor Clinical Review Note Banner */}
                      {latestReview && (
                        <div className="mt-2 p-2 rounded-md bg-primary/10 border border-primary/25 text-[11px] text-foreground">
                          <span className="font-semibold text-primary">Clinician Note: </span>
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
                      variant="ghost"
                      size="sm"
                      onClick={() => setPreviewDoc(doc)}
                      className="text-xs h-8 px-2.5 hover:text-primary"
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
            <DialogTitle className="text-base font-semibold">Upload Medical Record</DialogTitle>
            <DialogDescription className="text-xs">
              Upload PDF reports, imaging scans, or referral letters for clinical review.
            </DialogDescription>
          </DialogHeader>
          <DocumentUpload
            uploadEndpoint="/api/patient/documents"
            onSuccess={handleUploadSuccess}
            onCancel={() => setUploadOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Preview Dialog */}
      <DocumentPreview
        document={previewDoc}
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
      />
    </Card>
  );
}
