import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requirePatient } from "@/lib/supabase/clinic-auth";
import { canonicalizeActivationCode, hashActivationCode } from "@/lib/supabase/clinic-server";
import { validatePatientFullName } from "@/lib/supabase/profile";
import { ClinicActivationRpcResponse } from "@/types/clinic";

export const dynamic = "force-dynamic";

interface ActivateRequestBody {
  code?: string;
  fullName?: string;
}

export async function POST(request: NextRequest) {
  const supabase = createClient();
  const authCheck = await requirePatient(supabase);

  if (!authCheck.authorized) {
    return authCheck.response;
  }

  let body: ActivateRequestBody = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawInput = body.code?.trim() || "";
  const canonical = canonicalizeActivationCode(rawInput);

  // Validate canonical code length (128-bit hex token has 32 hex chars + 6 char prefix = 38 chars)
  if (!canonical || canonical.length < 12 || canonical.length > 64) {
    return NextResponse.json(
      { error: "Please enter a valid activation code (e.g. PHYSIO-XXXXXXXX-...)" },
      { status: 400 }
    );
  }

  // Compute SHA-256 hash of the canonicalized input
  const codeHash = hashActivationCode(canonical);

  try {
    // Exclusively execute the transaction-safe PostgreSQL RPC.
    // Non-atomic client/route fallbacks are strictly prohibited.
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "redeem_clinic_activation_code",
      { p_code_hash: codeHash }
    );

    if (rpcError) {
      // Function does not exist or table does not exist
      if (
        rpcError.code === "42883" ||
        rpcError.code === "42P01" ||
        rpcError.message?.includes("does not exist") ||
        rpcError.message?.includes("function")
      ) {
        return NextResponse.json(
          {
            error:
              "Clinic database setup is pending. Please contact your clinic administrator to apply the Milestone 1 migration.",
          },
          { status: 503 }
        );
      }

      console.error("RPC activation error code:", rpcError.code);
      return NextResponse.json(
        { error: "An error occurred while verifying the activation code. Please try again later." },
        { status: 500 }
      );
    }

    const rpcData = rpcResult as ClinicActivationRpcResponse;

    if (!rpcData || typeof rpcData !== "object") {
      return NextResponse.json(
        { error: "Invalid response from activation service" },
        { status: 500 }
      );
    }

    if (rpcData.success) {
      if (body.fullName) {
        const nameCheck = validatePatientFullName(body.fullName);
        if (nameCheck.valid && nameCheck.normalized) {
          try {
            const { data: updated } = await supabase
              .from("profiles")
              .update({ full_name: nameCheck.normalized })
              .eq("user_id", authCheck.context.patientId)
              .select("user_id")
              .maybeSingle();

            if (!updated) {
              await supabase.from("profiles").insert({
                user_id: authCheck.context.patientId,
                full_name: nameCheck.normalized,
                xp_total: 0,
                current_streak: 0,
                longest_streak: 0,
                level: 1,
              });
            }
          } catch {
            // Non-fatal if full_name column migration is pending
          }
        }
      }

      return NextResponse.json(
        {
          success: true,
          message: "Clinic activation successful. You are now connected with your clinician.",
          clinicId: rpcData.clinic_id,
        },
        { status: 200 }
      );
    } else {
      const statusCode =
        rpcData.code === "RATE_LIMIT_EXCEEDED"
          ? 429
          : rpcData.code === "ROLE_CONFLICT" || rpcData.code === "ACCOUNT_RESTRICTED"
          ? 403
          : 400;

      return NextResponse.json(
        {
          error: rpcData.error || "Activation failed",
          code: rpcData.code,
        },
        { status: statusCode }
      );
    }
  } catch (err) {
    console.error("Exception in activation route:", err instanceof Error ? err.name : "UnknownError");
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
