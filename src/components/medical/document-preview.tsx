"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  PatientDocument,
  DOCUMENT_CATEGORIES,
} from "@/types/patient-document";
import {
  FileText,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Clock,
  CheckCircle2,
  Loader2,
  Calendar,
  Lock,
} from "lucide-react";

interface DocumentPreviewProps {
  document: PatientDocument | null;
  open: boolean;
  onClose: () => void;
}

export function DocumentPreview({ document, open, onClose }: DocumentPreviewProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !document) {
      setSignedUrl(null);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    fetch(`/api/documents/${document.id}/access`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success || !json.signedUrl) {
          throw new Error(json.error || "Failed to generate signed document URL");
        }
        if (isMounted) {
          setSignedUrl(json.signedUrl);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || "Failed to load secure document preview");
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, document]);

  if (!document) return null;

  const categoryObj = DOCUMENT_CATEGORIES.find((c) => c.value === document.document_category);
  const isPdf = document.mime_type === "application/pdf";
  const isImage = document.mime_type.startsWith("image/");

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 flex flex-col gap-4">
        <DialogHeader className="border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-md bg-teal-500/20 text-teal-400 flex items-center justify-center">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold truncate max-w-md">
                  {document.file_name}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {categoryObj?.label || document.document_category} &bull; {(document.file_size / 1024).toFixed(1)} KB
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={`text-[11px] capitalize font-medium ${
                  document.review_status === "reviewed"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                    : document.review_status === "needs_attention"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                    : "border-neutral-500/40 bg-neutral-500/10 text-neutral-300"
                }`}
              >
                {document.review_status === "reviewed" && <CheckCircle2 className="h-3 w-3 mr-1" />}
                {document.review_status === "needs_attention" && <AlertCircle className="h-3 w-3 mr-1" />}
                {document.review_status === "pending" && <Clock className="h-3 w-3 mr-1" />}
                {document.review_status.replace("_", " ")}
              </Badge>

              {signedUrl && (
                <Button variant="outline" size="sm" asChild className="text-xs h-7">
                  <a href={signedUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-3 w-3 mr-1.5" />
                    Open Original
                  </a>
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        {/* Security watermark badge */}
        <div className="flex items-center gap-2 py-1 px-2.5 rounded bg-teal-500/10 border border-teal-500/20 text-[11px] text-teal-300">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            Encrypted Health Record &bull; Access authorized via 60-second single-use token &bull; HIPAA / GDPR Access-Logged
          </span>
        </div>

        {/* Viewer Area */}
        <div className="flex flex-col items-center justify-center min-h-[350px] w-full rounded-md border border-border bg-neutral-950 p-2">
          {loading && (
            <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin text-teal-400" />
              <p className="text-xs">Generating secure preview token...</p>
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center gap-2 p-6 text-center text-destructive">
              <AlertCircle className="h-8 w-8" />
              <p className="text-sm font-medium">{error}</p>
              <p className="text-xs text-muted-foreground">
                Your session token may have expired or you lack permissions to view this file.
              </p>
            </div>
          )}

          {!loading && !error && signedUrl && (
            <div className="w-full flex justify-center">
              {isPdf ? (
                <iframe
                  src={signedUrl}
                  title={document.file_name}
                  className="w-full h-[520px] rounded border border-neutral-800 bg-white"
                />
              ) : isImage ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={signedUrl}
                  alt={document.file_name}
                  className="max-h-[520px] max-w-full rounded object-contain shadow-lg"
                />
              ) : (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <FileText className="h-12 w-12 text-teal-400" />
                  <p className="text-sm text-foreground">Preview not supported in-app for this format.</p>
                  <Button size="sm" asChild className="text-xs">
                    <a href={signedUrl} target="_blank" rel="noopener noreferrer">
                      Download File
                    </a>
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Document Metadata Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs border-t pt-3">
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground font-medium">Document Description</span>
            <p className="text-foreground">
              {document.description || "No specific clinical notes attached to this upload."}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground font-medium">Uploaded Date</span>
            <p className="text-foreground flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              {new Date(document.created_at).toLocaleString()}
            </p>
          </div>
        </div>

        {/* Clinical Reviews Section */}
        {document.reviews && document.reviews.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-3">
            <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-400" />
              Clinical Review History ({document.reviews.length})
            </h4>
            <div className="flex flex-col gap-2">
              {document.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3 rounded-md bg-muted/20 border border-muted flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-teal-300">
                      Clinician Review ({rev.review_status.replace("_", " ")})
                    </span>
                    <span className="text-muted-foreground">
                      {new Date(rev.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-foreground whitespace-pre-wrap">{rev.clinical_note}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
