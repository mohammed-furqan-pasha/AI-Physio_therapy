"use client";

import { useState, useRef, ChangeEvent, DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PatientDocument,
  DocumentCategory,
  DOCUMENT_CATEGORIES,
  ALLOWED_MIME_TYPES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
} from "@/types/patient-document";
import { UploadCloud, FileText, AlertCircle, CheckCircle2, Loader2, X } from "lucide-react";

interface DocumentUploadProps {
  uploadEndpoint: string;
  onSuccess: (document: PatientDocument) => void;
  onCancel?: () => void;
}

export function DocumentUpload({
  uploadEndpoint,
  onSuccess,
  onCancel,
}: DocumentUploadProps) {
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState<DocumentCategory>("clinical_note");
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateSelectedFile = (selected: File): boolean => {
    setError(null);
    if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(selected.type)) {
      setError("Only PDF, JPEG, and PNG files are authorized for medical records.");
      return false;
    }

    if (selected.size > MAX_DOCUMENT_FILE_SIZE_BYTES) {
      setError(`File exceeds the 10MB limit (${(selected.size / (1024 * 1024)).toFixed(2)} MB).`);
      return false;
    }

    return true;
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (validateSelectedFile(selected)) {
        setFile(selected);
      } else {
        setFile(null);
      }
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const dropped = e.dataTransfer.files[0];
      if (validateSelectedFile(dropped)) {
        setFile(dropped);
      } else {
        setFile(null);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a document file to upload.");
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", category);
      if (description.trim()) {
        formData.append("description", description.trim());
      }

      const res = await fetch(uploadEndpoint, {
        method: "POST",
        body: formData,
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error || `Upload failed with HTTP ${res.status}`);
      }

      onSuccess(json.document);
    } catch (err: any) {
      setError(err?.message || "An unexpected error occurred during document upload.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {/* Drag & Drop Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
          dragOver
            ? "border-teal-500 bg-teal-500/10"
            : file
            ? "border-teal-500/40 bg-teal-500/5"
            : "border-muted-foreground/30 hover:border-teal-500/50 hover:bg-muted/10"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          onChange={handleFileChange}
          className="hidden"
        />

        {file ? (
          <div className="flex items-center gap-3 w-full">
            <div className="h-10 w-10 rounded-md bg-teal-500/20 text-teal-400 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">{file.name}</p>
              <p className="text-xs text-muted-foreground">
                {(file.size / 1024).toFixed(1)} KB &bull; {file.type || "Document"}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center gap-2">
            <div className="h-12 w-12 rounded-full bg-teal-500/10 text-teal-400 flex items-center justify-center">
              <UploadCloud className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                Click or drag & drop to upload medical record
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Authorized formats: PDF, JPEG, PNG (Max 10MB)
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Category Selection */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Document Category *</label>
        <Select
          value={category}
          onValueChange={(val) => setCategory(val as DocumentCategory)}
        >
          <SelectTrigger className="w-full text-xs">
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            {DOCUMENT_CATEGORIES.map((cat) => (
              <SelectItem key={cat.value} value={cat.value} className="text-xs">
                <div className="flex flex-col text-left">
                  <span className="font-medium">{cat.label}</span>
                  <span className="text-[10px] text-muted-foreground">{cat.description}</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Description / Clinical Notes */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-medium text-muted-foreground">Notes / Description (Optional)</label>
        <Input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="e.g., Post-op lumbar MRI scan with contrast, or Dr. Smith referral letter"
          className="text-xs"
          maxLength={250}
        />
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-center gap-2 p-2.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-xs">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-2 pt-2 border-t">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={uploading}
            className="text-xs"
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          size="sm"
          disabled={!file || uploading}
          className="bg-teal-600 hover:bg-teal-700 text-white text-xs"
        >
          {uploading ? (
            <>
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              Securing & Uploading...
            </>
          ) : (
            <>
              <UploadCloud className="mr-1.5 h-3.5 w-3.5" />
              Upload Medical Record
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
