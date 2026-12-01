import Anthropic from "@anthropic-ai/sdk";
import { loadAgentSystemPrompt } from "./agentPrompt";
import { fetchUrlTool } from "./fetchTool";
import type { ManualCertificateFields, VerifyRequestMeta } from "./types";

const MODEL = "claude-sonnet-4-5-20250929";
const MAX_TOOL_ROUNDS = 6;

export class MissingApiKeyError extends Error {
  constructor() {
    super(
      "ANTHROPIC_API_KEY is not configured. Add it to web/.env.local to enable verification."
    );
    this.name = "MissingApiKeyError";
  }
}

interface UploadedFile {
  base64: string;
  mediaType: string; // application/pdf | image/png | image/jpeg
}

function buildUserContent(
  manual: ManualCertificateFields | null,
  file: UploadedFile | null,
  meta: VerifyRequestMeta
): Anthropic.ContentBlockParam[] {
  const content: Anthropic.ContentBlockParam[] = [];

  const header = [
    `Today's date for reference: ${meta.todayDate}.`,
    meta.jurisdiction ? `Jurisdiction context supplied by submitter: ${meta.jurisdiction}.` : null,
    `Applicant consent to verification confirmed by submitter: ${meta.consentConfirmed ? "yes" : "not confirmed"}.`,
    meta.wantJson
      ? "Also include the machine-readable JSON output block in addition to the Markdown report."
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  content.push({ type: "text", text: header });

  if (manual) {
    const lines = [
      manual.holderName ? `Holder name: ${manual.holderName}` : null,
      manual.issuer ? `Issuing institution/platform: ${manual.issuer}` : null,
      manual.credential ? `Credential/course title: ${manual.credential}` : null,
      manual.country ? `Country: ${manual.country}` : null,
      manual.dateOnCertificate ? `Date on certificate: ${manual.dateOnCertificate}` : null,
      manual.credentialIdOrLink
        ? `Credential ID / verify link: ${manual.credentialIdOrLink}`
        : null,
      manual.additionalDetails ? `Additional details: ${manual.additionalDetails}` : null,
    ].filter(Boolean);

    content.push({
      type: "text",
      text: "Certificate details entered manually:\n" + lines.join("\n"),
    });
  }

  if (file) {
    if (file.mediaType === "application/pdf") {
      content.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: file.base64,
        },
      });
    } else {
      content.push({
        type: "image",
        source: {
          type: "base64",
          media_type: file.mediaType as "image/png" | "image/jpeg",
          data: file.base64,
        },
      });
    }
    content.push({
      type: "text",
      text: "The certificate file above was uploaded by the user. Extract its fields yourself; do not ask the user to retype what is already visible in the file.",
    });
  }

  content.push({
    type: "text",
    text: "Please verify this certificate and produce your standard report.",
  });

  return content;
}

const FETCH_TOOL: Anthropic.Tool = {
  name: "fetch_url",
  description:
    "Fetch a specific URL (e.g. an issuer's registry page, a certificate verify link, an accreditation body page) and return its visible text content. This is a fetch-only tool: there is no search engine, so you must already have or infer the URL to fetch.",
  input_schema: {
    type: "object",
    properties: {
      url: {
        type: "string",
        description: "Full https:// or http:// URL to fetch.",
      },
    },
    required: ["url"],
  },
};

export async function runVerification(
  manual: ManualCertificateFields | null,
  file: UploadedFile | null,
  meta: VerifyRequestMeta
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new MissingApiKeyError();
  }

  const client = new Anthropic({ apiKey });
  const system =
    loadAgentSystemPrompt() +
    "\n\n# Tool Access (v1 web app)\n\nYou have exactly one tool, `fetch_url`, which fetches a single URL and returns its visible text. There is no search engine in this version — you cannot discover unknown URLs, only fetch ones you already have (from the certificate, from the submitted details, or from your own background knowledge of an issuer's known official site). If you need to search the open web and cannot, say so plainly in Checks Performed/Gaps rather than fabricating a fetch.";

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: buildUserContent(manual, file, meta) },
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 4096,
      system,
      tools: [FETCH_TOOL],
      messages,
    });

    const toolUses = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
    );

    if (toolUses.length === 0 || response.stop_reason !== "tool_use") {
      const textBlocks = response.content.filter(
        (block): block is Anthropic.TextBlock => block.type === "text"
      );
      return textBlocks.map((b) => b.text).join("\n\n").trim();
    }

    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ContentBlockParam[] = [];
    for (const toolUse of toolUses) {
      if (toolUse.name === "fetch_url") {
        const input = toolUse.input as { url?: string };
        const result = await fetchUrlTool(input.url ?? "");
        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: JSON.stringify(result),
        });
      } else {
        toolResults.push({
          type: "tool_result",
          tool_use_id: toolUse.id,
          content: "Unknown tool.",
          is_error: true,
        });
      }
    }
    messages.push({ role: "user", content: toolResults });
  }

  return (
    "The verification process used too many tool calls without reaching a final report. " +
    "Please try again with fewer sources to check, or a more specific verify link."
  );
}
