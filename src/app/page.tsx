"use client";

import { useState, useEffect, FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Home() {
  const [holderName, setHolderName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [credential, setCredential] = useState("");
  const [country, setCountry] = useState("");
  const [dateOnCertificate, setDateOnCertificate] = useState("");
  const [credentialIdOrLink, setCredentialIdOrLink] = useState("");
  const [additionalDetails, setAdditionalDetails] = useState("");

  const [file, setFile] = useState<File | null>(null);
  // Set on mount, client-side only, so the server-rendered HTML never embeds
  // "now" and Next's static analysis doesn't flag a render-time clock read.
  const [todayDate, setTodayDate] = useState("");
  useEffect(() => {
    setTodayDate(new Date().toISOString().slice(0, 10));
  }, []);
  const [jurisdiction, setJurisdiction] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [wantJson, setWantJson] = useState(false);

  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setReport(null);

    const form = new FormData();
    form.set("holderName", holderName);
    form.set("issuer", issuer);
    form.set("credential", credential);
    form.set("country", country);
    form.set("dateOnCertificate", dateOnCertificate);
    form.set("credentialIdOrLink", credentialIdOrLink);
    form.set("additionalDetails", additionalDetails);
    form.set("todayDate", todayDate);
    form.set("jurisdiction", jurisdiction);
    form.set("consentConfirmed", String(consentConfirmed));
    form.set("wantJson", String(wantJson));
    if (file) form.set("file", file);

    try {
      const res = await fetch("/api/verify", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || `Request failed (${res.status}).`);
      } else {
        setReport(data.report);
      }
    } catch {
      setError("Network error contacting the verification service.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl p-6 font-sans">
      <h1 className="text-2xl font-semibold mb-1">Certificate Verification</h1>
      <p className="text-sm text-gray-600 mb-6">
        Submit certificate details manually, upload a file, or both. This produces an
        evidence-based report for human review — it does not make a hiring decision.
      </p>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className="space-y-3 border rounded-lg p-4">
          <h2 className="font-medium">Manual entry (optional if uploading a file)</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Holder name" value={holderName} onChange={setHolderName} />
            <Field label="Issuing institution / platform" value={issuer} onChange={setIssuer} />
            <Field label="Credential / course title" value={credential} onChange={setCredential} />
            <Field label="Country" value={country} onChange={setCountry} />
            <Field
              label="Date on certificate"
              value={dateOnCertificate}
              onChange={setDateOnCertificate}
            />
            <Field
              label="Credential ID / verify link"
              value={credentialIdOrLink}
              onChange={setCredentialIdOrLink}
            />
          </div>
          <label className="block text-sm">
            Additional details (signatory, disclaimers, anything else visible)
            <textarea
              className="mt-1 w-full border rounded px-2 py-1 text-sm"
              rows={3}
              value={additionalDetails}
              onChange={(e) => setAdditionalDetails(e.target.value)}
            />
          </label>
        </section>

        <section className="space-y-3 border rounded-lg p-4">
          <h2 className="font-medium">File upload (optional)</h2>
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file && <p className="text-xs text-gray-500">{file.name}</p>}
        </section>

        <section className="space-y-3 border rounded-lg p-4">
          <h2 className="font-medium">Context</h2>
          <label className="block text-sm">
            Today&apos;s date (the model has no clock; this stamps every source check)
            <input
              type="date"
              className="mt-1 w-full border rounded px-2 py-1 text-sm"
              value={todayDate}
              onChange={(e) => setTodayDate(e.target.value)}
              required
            />
          </label>
          <Field
            label="Jurisdiction (optional, if known)"
            value={jurisdiction}
            onChange={setJurisdiction}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(e) => setConsentConfirmed(e.target.checked)}
            />
            Applicant consent to this verification has been obtained
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={wantJson}
              onChange={(e) => setWantJson(e.target.checked)}
            />
            Also include machine-readable JSON output
          </label>
        </section>

        <button
          type="submit"
          disabled={loading}
          className="bg-black text-white rounded px-4 py-2 text-sm disabled:opacity-50"
        >
          {loading ? "Verifying…" : "Verify Certificate"}
        </button>
      </form>

      {error && (
        <div className="mt-6 border border-red-300 bg-red-50 text-red-800 rounded-lg p-4 text-sm whitespace-pre-wrap">
          {error}
        </div>
      )}

      {report && (
        <article className="mt-6 border rounded-lg p-4 prose prose-sm max-w-none">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{report}</ReactMarkdown>
        </article>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-sm">
      {label}
      <input
        type="text"
        className="mt-1 w-full border rounded px-2 py-1 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
