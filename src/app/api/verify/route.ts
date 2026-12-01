import { NextRequest, NextResponse } from "next/server";
import { MissingApiKeyError, runVerification } from "@/lib/verify";
import type { ManualCertificateFields, VerifyRequestMeta, VerifyResponse } from "@/lib/types";

const ALLOWED_FILE_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

function str(form: FormData, key: string): string | undefined {
  const v = form.get(key);
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;
}

export async function POST(req: NextRequest): Promise<NextResponse<VerifyResponse>> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid form submission." }, { status: 400 });
  }

  const todayDate = str(form, "todayDate");
  if (!todayDate) {
    return NextResponse.json(
      { ok: false, error: "todayDate is required (the model has no clock of its own)." },
      { status: 400 }
    );
  }

  const manual: ManualCertificateFields = {
    holderName: str(form, "holderName"),
    issuer: str(form, "issuer"),
    credential: str(form, "credential"),
    country: str(form, "country"),
    dateOnCertificate: str(form, "dateOnCertificate"),
    credentialIdOrLink: str(form, "credentialIdOrLink"),
    additionalDetails: str(form, "additionalDetails"),
  };
  const hasManualDetails = Object.values(manual).some(Boolean);

  const meta: VerifyRequestMeta = {
    todayDate,
    jurisdiction: str(form, "jurisdiction"),
    consentConfirmed: str(form, "consentConfirmed") === "true",
    wantJson: str(form, "wantJson") === "true",
  };

  let file: { base64: string; mediaType: string } | null = null;
  const uploaded = form.get("file");
  if (uploaded instanceof File && uploaded.size > 0) {
    if (!ALLOWED_FILE_TYPES.has(uploaded.type)) {
      return NextResponse.json(
        { ok: false, error: `Unsupported file type: ${uploaded.type}. Use PDF, PNG, or JPG.` },
        { status: 400 }
      );
    }
    if (uploaded.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { ok: false, error: "File too large. Max 10MB." },
        { status: 400 }
      );
    }
    const buf = Buffer.from(await uploaded.arrayBuffer());
    file = { base64: buf.toString("base64"), mediaType: uploaded.type };
  }

  if (!hasManualDetails && !file) {
    return NextResponse.json(
      { ok: false, error: "Provide either manual certificate details or an uploaded file." },
      { status: 400 }
    );
  }

  try {
    const report = await runVerification(hasManualDetails ? manual : null, file, meta);
    return NextResponse.json({ ok: true, report });
  } catch (err) {
    if (err instanceof MissingApiKeyError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 501 });
    }
    const message = err instanceof Error ? err.message : "Unknown error during verification.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
