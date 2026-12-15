import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifyDocumentReadAccess } from "@/lib/supabase/document-auth";
import { createDocumentSignedUrl } from "@/lib/supabase/document-storage";
import { logDocumentAccessTokenIssued } from "@/lib/supabase/patient-documents";

export const dynamic = "force-dynamic";

interface RouteParams {
  params: { id: string };
}

/**
 * GET /api/documents/[id]/access
 * Generates a short-lived signed URL for an authorized patient or doctor to view/download a record.
 * Strictly verifies authorization, logs audit access event, and sets 60-second URL expiration.
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const documentId = params.id;

  // Verify read authorization (Patient owner OR Active Care-team Doctor)
  const authResult = await verifyDocumentReadAccess(supabase, user.id, documentId);

  if (!authResult.authorized || !authResult.document) {
    return NextResponse.json(
      { error: authResult.error || "Forbidden: You do not have access to this document" },
      { status: authResult.statusCode || 403 }
    );
  }

  const document = authResult.document;

  // Generate 60-second signed download URL from private storage
  const signedResult = await createDocumentSignedUrl(
    supabase,
    document.storage_path,
    60
  );

  if (!signedResult.signedUrl) {
    return NextResponse.json(
      { error: signedResult.error || "Failed to generate signed document access URL" },
      { status: 500 }
    );
  }

  // Record audit access token issuance event (differentiating URL issuance from completed transfer)
  const ipAddress = req.headers.get("x-forwarded-for")?.split(",")[0] || null;
  const userAgent = req.headers.get("user-agent") || null;
  await logDocumentAccessTokenIssued(supabase, {
    document_id: documentId,
    action: "view_token_issued",
    ip_address: ipAddress,
    user_agent: userAgent,
  });

  return NextResponse.json(
    {
      success: true,
      signedUrl: signedResult.signedUrl,
      expiresIn: 60,
      fileName: document.file_name,
      mimeType: document.mime_type,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, private",
        Pragma: "no-cache",
      },
    }
  );
}
