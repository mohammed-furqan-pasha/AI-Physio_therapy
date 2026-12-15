import { SupabaseClient } from "@supabase/supabase-js";
import {
  DocumentExtractionDraft,
  ExtractedExerciseDraftItem,
} from "@/types/document-extraction";

function isMissingRpcError(err: any): boolean {
  if (!err) return false;
  return (
    err.code === "42883" ||
    err.code === "PGRST202" ||
    Boolean(err.message?.includes("does not exist"))
  );
}

/**
 * Lists all saved AI extraction drafts and their extracted exercise items
 * for a given medical document, scoped strictly to clinicId.
 */
export async function listDocumentExtractions(
  supabase: SupabaseClient,
  documentId: string,
  clinicId: string
): Promise<{
  success: boolean;
  extractions: DocumentExtractionDraft[];
  error?: string;
}> {
  try {
    const { data: rows, error: listError } = await supabase
      .from("patient_document_extractions")
      .select("*")
      .eq("document_id", documentId)
      .eq("clinic_id", clinicId)
      .order("created_at", { ascending: false });

    if (listError) {
      if (listError.code === "42P01" || listError.message?.includes("does not exist")) {
        return {
          success: false,
          extractions: [],
          error:
            "Document extraction database tables are not initialized. Please apply the Task 005 SQL migration.",
        };
      }
      return { success: false, extractions: [], error: listError.message };
    }

    if (!rows || rows.length === 0) {
      return { success: true, extractions: [] };
    }

    const extractionIds = rows.map((r: any) => r.id);
    const itemsByExtractionId: Record<string, ExtractedExerciseDraftItem[]> = {};

    try {
      const { data: itemRows, error: itemError } = await supabase
        .from("patient_document_extracted_exercises")
        .select("*")
        .in("extraction_id", extractionIds)
        .order("order_index", { ascending: true });

      if (!itemError && itemRows) {
        for (const item of itemRows as any[]) {
          if (!itemsByExtractionId[item.extraction_id]) {
            itemsByExtractionId[item.extraction_id] = [];
          }
          itemsByExtractionId[item.extraction_id].push({
            id: item.id,
            extraction_id: item.extraction_id,
            document_id: item.document_id,
            clinic_id: item.clinic_id,
            patient_id: item.patient_id,
            order_index: item.order_index,
            source_exercise_name: item.source_exercise_name,
            matched_catalog_exercise_id: item.matched_catalog_exercise_id ?? null,
            matched_catalog_exercise_name: item.matched_catalog_exercise_name ?? null,
            match_status: item.match_status,
            target_sets: item.target_sets ?? null,
            target_reps_per_set: item.target_reps_per_set ?? null,
            frequency_per_week: item.frequency_per_week ?? null,
            duration_seconds: item.duration_seconds ?? null,
            rest_duration_seconds: item.rest_duration_seconds ?? null,
            body_side: item.body_side ?? null,
            clinical_notes: item.clinical_notes ?? null,
            source_page: item.source_page ?? null,
            source_excerpt: item.source_excerpt ?? null,
            confidence_or_uncertainty: item.confidence_label || item.confidence_or_uncertainty || "ambiguous",
            uncertainty_reason: item.uncertainty_reason ?? null,
            requires_manual_review: Boolean(item.requires_manual_review),
            created_at: item.created_at,
          });
        }
      }
    } catch {
      // Proceed with empty items if child query fails
    }

    const extractions: DocumentExtractionDraft[] = rows.map((r: any) => ({
      id: r.id,
      document_id: r.document_id,
      patient_id: r.patient_id,
      clinic_id: r.clinic_id,
      requested_by: r.requested_by,
      idempotency_key: r.idempotency_key ?? null,
      extraction_status: r.extraction_status,
      provider: r.provider || "gemini",
      model: r.model,
      document_summary: r.document_summary ?? null,
      raw_extraction_json: r.raw_extraction_json ?? null,
      validation_warnings: Array.isArray(r.validation_warnings) ? r.validation_warnings : [],
      error_code: r.error_code ?? null,
      error_message: r.error_message ?? null,
      created_at: r.created_at,
      completed_at: r.completed_at ?? null,
      exercises: itemsByExtractionId[r.id] || [],
    }));

    return { success: true, extractions };
  } catch (err: any) {
    return {
      success: false,
      extractions: [],
      error: err?.message || "Failed to load document extractions",
    };
  }
}

export interface BeginExtractionResult {
  status: "created" | "reused" | "conflict" | "rate_limited" | "error";
  extractionId?: string;
  existingExtraction?: DocumentExtractionDraft;
  error?: string;
  statusCode: number;
}

/**
 * Atomically initiates an extraction draft, checking idempotency,
 * active processing locks, and per-document rate limits.
 */
export async function beginDocumentExtraction(
  supabase: SupabaseClient,
  payload: {
    documentId: string;
    clinicId: string;
    patientId: string;
    doctorId: string;
    model: string;
    idempotencyKey?: string | null;
  }
): Promise<BeginExtractionResult> {
  try {
    if (typeof (supabase as any).rpc === "function") {
      const { data, error } = await supabase.rpc("begin_document_extraction", {
        p_document_id: payload.documentId,
        p_model: payload.model,
        p_idempotency_key: payload.idempotencyKey || null,
      });

      if (!error && data) {
        const res = typeof data === "string" ? JSON.parse(data) : data;
        if (res.status === "reused" && res.extraction_id) {
          const existing = await listDocumentExtractions(
            supabase,
            payload.documentId,
            payload.clinicId
          );
          const found = existing.extractions.find((e) => e.id === res.extraction_id);
          return {
            status: "reused",
            extractionId: res.extraction_id,
            existingExtraction: found,
            statusCode: 200,
          };
        }
        if (res.status === "conflict") {
          return {
            status: "conflict",
            error: "An AI extraction is already in progress for this document.",
            statusCode: 409,
          };
        }
        if (res.status === "rate_limited") {
          return {
            status: "rate_limited",
            error: "Extraction rate limit reached for this document. Please wait before retrying.",
            statusCode: 429,
          };
        }
        if (res.status === "created" && res.extraction_id) {
          return {
            status: "created",
            extractionId: res.extraction_id,
            statusCode: 201,
          };
        }
      }

      if (error && !isMissingRpcError(error)) {
        return {
          status: "error",
          error: error.message || "Failed to initialize document extraction",
          statusCode: error.message?.includes("Forbidden") ? 403 : 500,
        };
      }
    }

    // Fallback for mocked unit tests without RPCs
    if (payload.idempotencyKey) {
      const { data: existingByKey } = await supabase
        .from("patient_document_extractions")
        .select("*")
        .eq("document_id", payload.documentId)
        .eq("requested_by", payload.doctorId)
        .eq("idempotency_key", payload.idempotencyKey)
        .maybeSingle();

      if (existingByKey) {
        return {
          status: "reused",
          extractionId: existingByKey.id,
          existingExtraction: {
            ...existingByKey,
            validation_warnings: existingByKey.validation_warnings || [],
            exercises: [],
          },
          statusCode: 200,
        };
      }
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("patient_document_extractions")
      .insert({
        document_id: payload.documentId,
        clinic_id: payload.clinicId,
        patient_id: payload.patientId,
        requested_by: payload.doctorId,
        idempotency_key: payload.idempotencyKey || null,
        extraction_status: "processing",
        provider: "gemini",
        model: payload.model,
        validation_warnings: [],
      })
      .select()
      .single();

    if (insertErr || !inserted) {
      return {
        status: "error",
        error: insertErr?.message || "Failed to create extraction draft",
        statusCode: 500,
      };
    }

    return {
      status: "created",
      extractionId: inserted.id,
      statusCode: 201,
    };
  } catch (err: any) {
    return {
      status: "error",
      error: err?.message || "Internal error initializing extraction",
      statusCode: 500,
    };
  }
}

/**
 * Atomically completes an extraction draft and persists extracted exercise items.
 */
export async function completeDocumentExtraction(
  supabase: SupabaseClient,
  payload: {
    extractionId: string;
    documentId: string;
    clinicId: string;
    patientId: string;
    doctorId: string;
    model: string;
    documentSummary: string | null;
    rawExtractionJson: Record<string, unknown>;
    validationWarnings: string[];
    exercises: ExtractedExerciseDraftItem[];
  }
): Promise<{
  success: boolean;
  extraction?: DocumentExtractionDraft;
  error?: string;
}> {
  try {
    const rpcExercises = payload.exercises.map((ex) => ({
      order_index: ex.order_index,
      source_exercise_name: ex.source_exercise_name,
      matched_catalog_exercise_id: ex.matched_catalog_exercise_id,
      match_status: ex.match_status,
      target_sets: ex.target_sets,
      target_reps_per_set: ex.target_reps_per_set,
      frequency_per_week: ex.frequency_per_week,
      duration_seconds: ex.duration_seconds,
      rest_duration_seconds: ex.rest_duration_seconds,
      body_side: ex.body_side,
      clinical_notes: ex.clinical_notes,
      source_page: ex.source_page,
      source_excerpt: ex.source_excerpt,
      confidence_label: ex.confidence_or_uncertainty,
      uncertainty_reason: ex.uncertainty_reason,
      requires_manual_review: ex.requires_manual_review,
    }));

    if (typeof (supabase as any).rpc === "function") {
      const { data, error } = await supabase.rpc("complete_document_extraction", {
        p_extraction_id: payload.extractionId,
        p_document_summary: payload.documentSummary,
        p_raw_extraction_json: payload.rawExtractionJson,
        p_validation_warnings: payload.validationWarnings,
        p_exercises: rpcExercises,
      });

      if (!error && data) {
        const parsed = typeof data === "string" ? JSON.parse(data) : data;
        return {
          success: true,
          extraction: {
            id: parsed.id || payload.extractionId,
            document_id: payload.documentId,
            clinic_id: payload.clinicId,
            patient_id: payload.patientId,
            requested_by: payload.doctorId,
            extraction_status: "completed",
            provider: "gemini",
            model: payload.model,
            document_summary: payload.documentSummary,
            raw_extraction_json: payload.rawExtractionJson,
            validation_warnings: payload.validationWarnings,
            error_code: null,
            error_message: null,
            created_at: parsed.created_at || new Date().toISOString(),
            completed_at: parsed.completed_at || new Date().toISOString(),
            exercises: payload.exercises,
          },
        };
      }

      if (error && !isMissingRpcError(error)) {
        return { success: false, error: error.message };
      }
    }

    // Fallback for mocked unit tests without RPCs
    const completedAt = new Date().toISOString();
    const { data: updated, error: updateError } = await supabase
      .from("patient_document_extractions")
      .update({
        extraction_status: "completed",
        document_summary: payload.documentSummary,
        raw_extraction_json: payload.rawExtractionJson,
        validation_warnings: payload.validationWarnings,
        completed_at: completedAt,
      })
      .eq("id", payload.extractionId)
      .select()
      .single();

    if (updateError) {
      return { success: false, error: updateError.message };
    }

    if (rpcExercises.length > 0) {
      const rowsToInsert = rpcExercises.map((ex) => ({
        extraction_id: payload.extractionId,
        document_id: payload.documentId,
        clinic_id: payload.clinicId,
        patient_id: payload.patientId,
        ...ex,
      }));
      const { error: exInsertErr } = await supabase
        .from("patient_document_extracted_exercises")
        .insert(rowsToInsert);

      if (exInsertErr) {
        return { success: false, error: exInsertErr.message };
      }
    }

    return {
      success: true,
      extraction: {
        id: updated?.id || payload.extractionId,
        document_id: payload.documentId,
        clinic_id: payload.clinicId,
        patient_id: payload.patientId,
        requested_by: payload.doctorId,
        extraction_status: "completed",
        provider: "gemini",
        model: payload.model,
        document_summary: payload.documentSummary,
        raw_extraction_json: payload.rawExtractionJson,
        validation_warnings: payload.validationWarnings,
        error_code: null,
        error_message: null,
        created_at: updated?.created_at || completedAt,
        completed_at: completedAt,
        exercises: payload.exercises,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to persist completed extraction",
    };
  }
}

/**
 * Records a sanitized failure state on an extraction attempt.
 * Never persists document content or secret credentials.
 */
export async function failDocumentExtraction(
  supabase: SupabaseClient,
  payload: {
    extractionId: string;
    errorCode: string;
    errorMessage: string;
  }
): Promise<void> {
  try {
    if (typeof (supabase as any).rpc === "function") {
      const { error } = await supabase.rpc("fail_document_extraction", {
        p_extraction_id: payload.extractionId,
        p_error_code: payload.errorCode,
        p_error_message: payload.errorMessage.slice(0, 300),
      });
      if (!error || !isMissingRpcError(error)) {
        return;
      }
    }

    await supabase
      .from("patient_document_extractions")
      .update({
        extraction_status: "failed",
        error_code: payload.errorCode,
        error_message: payload.errorMessage.slice(0, 300),
        completed_at: new Date().toISOString(),
      })
      .eq("id", payload.extractionId);
  } catch {
    // Best-effort failure status update
  }
}
