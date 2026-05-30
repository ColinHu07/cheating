import type { EmailCard, EmailInsight } from "@/lib/types";

interface HeaderLike {
  name?: string | null;
  value?: string | null;
}

interface MessagePartLike {
  mimeType?: string | null;
  filename?: string | null;
  body?: {
    data?: string | null;
  } | null;
  parts?: MessagePartLike[] | null;
}

interface GmailMessageLike {
  id?: string | null;
  threadId?: string | null;
  snippet?: string | null;
  payload?: (MessagePartLike & { headers?: HeaderLike[] | null }) | null;
  labelIds?: string[] | null;
  internalDate?: string | null;
}

export function decodeBase64Url(data = "") {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Buffer.from(padded, "base64").toString("utf8");
}

export function getHeader(headers: HeaderLike[] | null | undefined, name: string) {
  const found = headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase());
  return found?.value ?? "";
}

export function extractPlainText(payload: MessagePartLike | null | undefined): string {
  if (!payload) return "";

  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }

  const childText = payload.parts?.map((part) => extractPlainText(part)).filter(Boolean).join("\n") ?? "";
  if (childText) return childText;

  if (payload.body?.data && payload.mimeType?.startsWith("text/")) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, " ");
  }

  return "";
}

export function normalizeEmailText(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/\nOn .+ wrote:\n[\s\S]+$/i, "")
    .replace(/\n>.+/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseDisplayName(fromHeader: string) {
  const match = fromHeader.match(/^(.*?)\s*<(.+?)>$/);
  if (!match) {
    return {
      name: fromHeader || "Unknown sender",
      email: fromHeader || "unknown@example.com"
    };
  }

  return {
    name: match[1].replace(/^"|"$/g, "").trim() || match[2],
    email: match[2].trim()
  };
}

export function hasAttachment(payload: MessagePartLike | null | undefined): boolean {
  if (!payload) return false;
  if (payload.filename) return true;
  return payload.parts?.some((part) => hasAttachment(part)) ?? false;
}

export function makeFallbackInsight(body: string, subject = ""): EmailInsight {
  const text = `${subject}\n${body}`.toLowerCase();
  const asksForReply = /\b(can you|could you|would you|please|let me know|send|review|approve|meet|available)\b/.test(text);
  const isSchedule = /\b(meet|calendar|available|tuesday|wednesday|thursday|friday|next week)\b/.test(text);
  const isUrgent = /\b(today|tonight|tomorrow|asap|urgent|eod|friday)\b/.test(text);
  const deadline = extractDeadline(body);
  const ask = extractAsk(body, asksForReply);

  return {
    relationship: inferRelationship(body, subject),
    intent: asksForReply ? (isSchedule ? "Scheduling request" : "Needs response") : "FYI",
    ask,
    deadline,
    urgency: isUrgent ? "high" : asksForReply ? "medium" : "low",
    suggestedAction: asksForReply ? "Draft a concise reply and save it for review." : "Ignore or save for later.",
    summary: summarizeSentence(body),
    threadSummary: summarizeSentence(body),
    actionItems: asksForReply ? [ask] : [],
    followUps: asksForReply
      ? [
          {
            id: `followup-${slugify(subject || ask)}`,
            label: ask,
            due: deadline === "None" ? undefined : deadline,
            source: isSchedule ? "calendar" : "email"
          }
        ]
      : [],
    riskFlags: isSchedule ? ["Calendar-aware reply recommended"] : []
  };
}

export function gmailMessageToEmailCard(message: GmailMessageLike, insight?: EmailInsight): EmailCard {
  const headers = message.payload?.headers ?? [];
  const from = parseDisplayName(getHeader(headers, "From"));
  const subject = getHeader(headers, "Subject") || "(no subject)";
  const toHeader = getHeader(headers, "To");
  const ccHeader = getHeader(headers, "Cc");
  const recipients = [toHeader, ccHeader].filter(Boolean);
  const body = normalizeEmailText(extractPlainText(message.payload) || message.snippet || "");
  const receivedAt = message.internalDate ? new Date(Number(message.internalDate)).toISOString() : new Date().toISOString();

  return {
    id: message.id ?? crypto.randomUUID(),
    threadId: message.threadId ?? message.id ?? crypto.randomUUID(),
    source: "gmail",
    senderName: from.name,
    senderEmail: from.email,
    recipients,
    externalRecipientCount: Math.max(1, recipients.join(",").split(",").filter(Boolean).length),
    subject,
    receivedAt,
    snippet: message.snippet ?? body.slice(0, 140),
    body,
    threadText: body,
    unread: message.labelIds?.includes("UNREAD") ?? true,
    hasAttachments: hasAttachment(message.payload),
    messageIdHeader: getHeader(headers, "Message-ID"),
    referencesHeader: getHeader(headers, "References"),
    insight: insight ?? makeFallbackInsight(body, subject)
  };
}

function summarizeSentence(text: string) {
  const cleaned = normalizeEmailText(text);
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0];
  return firstSentence?.slice(0, 220) || "No readable email body found.";
}

function extractAsk(text: string, asksForReply: boolean) {
  if (!asksForReply) return "No action needed.";
  const sentence = text.split(/(?<=[.!?])\s+/).find((part) => /\b(can you|could you|would you|please|let me know|send|review|approve|meet|available)\b/i.test(part));
  return sentence?.replace(/\s+/g, " ").trim().slice(0, 180) || "Reply with the requested information.";
}

function extractDeadline(text: string) {
  const match = text.match(/\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|next week|by eod)\b/i);
  return match?.[0] ?? "None";
}

function inferRelationship(body: string, subject: string) {
  const text = `${subject} ${body}`.toLowerCase();
  if (text.includes("proposal") || text.includes("client")) return "Client / active thread";
  if (text.includes("meet") || text.includes("calendar")) return "Scheduling thread";
  if (text.includes("newsletter") || text.includes("digest")) return "Newsletter";
  return "Recent conversation";
}

function slugify(input: string) {
  return input.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "item";
}
