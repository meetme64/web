import * as cheerio from "cheerio";

const MAX_BYTES = 200_000; // cap raw response size we read
const MAX_TEXT_CHARS = 8_000; // cap extracted text returned to the model
const TIMEOUT_MS = 15_000;

export interface FetchToolResult {
  ok: boolean;
  url: string;
  status?: number;
  contentType?: string;
  text?: string;
  error?: string;
}

/**
 * Fetch-only web verification tool (v1 scope). No search engine — the model
 * can only fetch a URL it already has (from the certificate, from the
 * extracted details, or from its own background knowledge of an issuer's
 * known site). This mirrors the "fetch-only, search added later" decision.
 */
export async function fetchUrlTool(rawUrl: string): Promise<FetchToolResult> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, url: rawUrl, error: "Not a valid URL." };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, url: rawUrl, error: "Only http/https URLs are allowed." };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; CertificateVerificationBot/1.0; +educheck)",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
      },
    });

    const contentType = res.headers.get("content-type") || "";
    const buf = await res.arrayBuffer();
    const bytes = buf.byteLength > MAX_BYTES ? buf.slice(0, MAX_BYTES) : buf;
    const raw = Buffer.from(bytes).toString("utf-8");

    let text: string;
    if (contentType.includes("html")) {
      const $ = cheerio.load(raw);
      $("script, style, noscript, svg").remove();
      text = $("body").text().replace(/\s+/g, " ").trim();
    } else {
      text = raw.replace(/\s+/g, " ").trim();
    }

    if (text.length > MAX_TEXT_CHARS) {
      text = text.slice(0, MAX_TEXT_CHARS) + " …[truncated]";
    }

    return {
      ok: res.ok,
      url: res.url || url.toString(),
      status: res.status,
      contentType,
      text,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown fetch error";
    return { ok: false, url: rawUrl, error: message };
  } finally {
    clearTimeout(timeout);
  }
}
