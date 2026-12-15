import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { verifyDocumentReadAccess } from "@/lib/supabase/document-auth";
import { fetchExercisesServer } from "@/lib/supabase/exercises-server";
import {
  approveExtractionAndCreatePrescription,
  getExtractionApprovalStatus,
} from "@/lib/supabase/document-approvals/approval-server";
import { ApproveExtractionPayload } from "@/types/document-approval";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: { id: string };
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
};

/**
 * GET /api/doctor/extractions/[id]/approve
 * Returns the existing clinical approval record (if any) for an extraction draft.
 */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId, clinicId } = auth.context;
  const extractionId = params.id;

  const { data: extraction, error: extErr } = await supabase
    .from("patient_document_extractions")
    .select("id, document_id, clinic_id")
    .eq("id", extractionId)
    .maybeSingle();

  if (extErr) {
    return NextResponse.json(
      { error: "Failed to verify extraction draft" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  if (!extraction) {
    return NextResponse.json(
      { error: "Extraction draft not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  if (extraction.clinic_id !== clinicId) {
    return NextResponse.json(
      { error: "Forbidden: Cross-clinic access denied" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const docAccess = await verifyDocumentReadAccess(supabase, doctorId, extraction.document_id);
  if (!docAccess.authorized) {
    return NextResponse.json(
      { error: docAccess.error || "Forbidden" },
      { status: docAccess.statusCode || 403, headers: NO_STORE_HEADERS }
    );
  }

  const statusResult = await getExtractionApprovalStatus(supabase, extractionId, clinicId);
  if (!statusResult.success) {
    return NextResponse.json(
      { error: statusResult.error || "Failed to load approval status" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      success: true,
      approved: statusResult.approved,
      approval: statusResult.approval ?? null,
    },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

/**
 * POST /api/doctor/extractions/[id]/approve
 * Clinician explicitly approves edited exercise selections and creates a Milestone 2
 * treatment program atomically with provenance tracking.
 * Never invokes Gemini or trusts client-supplied doctor/clinic/patient IDs.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId, clinicId } = auth.context;
  const extractionId = params.id;

  let body: ApproveExtractionPayload;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON request body", code: "INVALID_JSON" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const headerIdemKey = req.headers?.get("x-idempotency-key")?.trim();
  if (headerIdemKey && !body.idempotencyKey) {
    body.idempotencyKey = headerIdemKey.slice(0, 128);
  }

  const catalog = await fetchExercisesServer();
  const validCatalogIds = new Set(catalog.map((c) => c.id));

  const result = await approveExtractionAndCreatePrescription(supabase, {
    extractionId,
    doctorId,
    clinicId,
    payload: body,
    validCatalogIds,
  });

  if (!result.success) {
    return NextResponse.json(
      {
        success: false,
        error: result.error || "Failed to approve extraction",
        code: result.code || "APPROVAL_FAILED",
      },
      { status: result.statusCode, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      success: true,
      reused: Boolean(result.reused),
      approvalId: result.approvalId,
      treatmentProgramId: result.treatmentProgramId,
      approvedAt: result.approvedAt,
    },
    { status: result.statusCode, headers: NO_STORE_HEADERS }
  );
}
