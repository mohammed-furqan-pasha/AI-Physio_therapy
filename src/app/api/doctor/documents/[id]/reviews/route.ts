import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireDoctor } from "@/lib/supabase/clinic-auth";
import { verifyDocumentReviewAccess } from "@/lib/supabase/document-auth";
import {
  insertDocumentReview,
  logDocumentAccessEvent,
} from "@/lib/supabase/patient-documents";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: { id: string };
}

/**
 * POST /api/doctor/documents/[id]/reviews
 * Submits a clinical review note and status change for a patient medical record.
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const auth = await requireDoctor(supabase);

  if (!auth.authorized) {
    return auth.response;
  }

  const { doctorId } = auth.context;
  const documentId = params.id;

  // Verify clinician has active care-team review access for this document
  const reviewAuth = await verifyDocumentReviewAccess(supabase, doctorId, documentId);

  if (!reviewAuth.authorized || !reviewAuth.document || !reviewAuth.clinicId) {
    return NextResponse.json(
      { error: reviewAuth.error || "Forbidden: Cannot review this medical document" },
      { status: reviewAuth.statusCode || 403 }
    );
  }

  try {
    const body = await req.json();
    const { clinical_note, review_status } = body || {};

    if (!clinical_note || typeof clinical_note !== "string" || clinical_note.trim().length === 0) {
      return NextResponse.json(
        { error: "Clinical review note cannot be empty" },
        { status: 400 }
      );
    }

    if (review_status !== "reviewed" && review_status !== "needs_attention") {
      return NextResponse.json(
        { error: "Review status must be either 'reviewed' or 'needs_attention'" },
        { status: 400 }
      );
    }

    const reviewResult = await insertDocumentReview(supabase, {
      document_id: documentId,
      doctor_id: doctorId,
      clinic_id: reviewAuth.clinicId,
      clinical_note: clinical_note.trim(),
      review_status,
    });

    if (!reviewResult.success || !reviewResult.review) {
      return NextResponse.json(
        { error: reviewResult.error || "Failed to save clinical review" },
        { status: 500 }
      );
    }

    // Log access event
    const ipAddress = req.headers.get("x-forwarded-for")?.split(",")[0] || null;
    const userAgent = req.headers.get("user-agent") || null;
    await logDocumentAccessEvent(supabase, {
      document_id: documentId,
      user_id: doctorId,
      action: "review",
      ip_address: ipAddress,
      user_agent: userAgent,
    });

    return NextResponse.json(
      {
        success: true,
        review: reviewResult.review,
        documentStatus: review_status,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Invalid review payload or internal server error" },
      { status: 500 }
    );
  }
}
