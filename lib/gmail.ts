import { google } from "googleapis";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import type { EmailCard, EmailFeedResponse, GmailDraftResult } from "@/lib/types";
import { analyzeEmail } from "@/lib/ai";
import { gmailMessageToEmailCard, normalizeEmailText } from "@/lib/emailParser";
import { getAuthorizedClient, googleConfigured } from "@/lib/googleAuth";
import { mockEmails } from "@/lib/mockData";
import { canStoreTokens } from "@/lib/tokenStore";

export async function getEmailFeed(cookies: ReadonlyRequestCookies, forceMock = false): Promise<EmailFeedResponse> {
  if (forceMock) {
    return {
      source: "mock",
      configured: googleConfigured(),
      connected: false,
      note: "Using mock mode.",
      emails: mockEmails
    };
  }

  const configured = googleConfigured() && canStoreTokens();
  const auth = configured ? await getAuthorizedClient(cookies) : null;

  if (!auth) {
    return {
      source: "mock",
      configured,
      connected: false,
      note: configured ? "Connect Gmail to use live unread messages." : "Set Google OAuth env vars to enable live Gmail.",
      emails: mockEmails
    };
  }

  try {
    const gmail = google.gmail({ version: "v1", auth });
    const list = await gmail.users.messages.list({
      userId: "me",
      q: "is:unread newer_than:14d -category:promotions -category:social",
      maxResults: 8
    });

    const ids = list.data.messages ?? [];
    if (ids.length === 0) {
      return {
        source: "gmail",
        configured: true,
        connected: true,
        note: "No unread messages matched the triage query.",
        emails: []
      };
    }

    const emails = await Promise.all(
      ids.map(async ({ id }) => {
        const message = await gmail.users.messages.get({
          userId: "me",
          id: id ?? "",
          format: "full"
        });
        const card = gmailMessageToEmailCard(message.data);
        card.threadText = await getThreadText(gmail, card.threadId, card.body);
        card.insight = await analyzeEmail(card);
        return card;
      })
    );

    return {
      source: "gmail",
      configured: true,
      connected: true,
      emails
    };
  } catch (error) {
    console.warn("Gmail fallback:", error);
    return {
      source: "mock",
      configured: true,
      connected: false,
      note: "Gmail could not be reached, so the app is showing mock emails.",
      emails: mockEmails
    };
  }
}

export async function createDraft(cookies: ReadonlyRequestCookies, email: EmailCard, body: string): Promise<GmailDraftResult> {
  const auth = await getAuthorizedClient(cookies);
  if (!auth || email.source === "mock") {
    return {
      id: `mock-draft-${Date.now()}`,
      mode: "mock",
      message: "Mock draft saved. Connect Gmail to create a real Gmail draft."
    };
  }

  const gmail = google.gmail({ version: "v1", auth });
  const raw = buildReplyRaw(email, body);
  const response = await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: {
        threadId: email.threadId,
        raw
      }
    }
  });

  return {
    id: response.data.id ?? "gmail-draft",
    mode: "gmail",
    message: "Gmail draft created. Nothing was sent."
  };
}

async function getThreadText(gmail: ReturnType<typeof google.gmail>, threadId: string, fallback: string) {
  try {
    const thread = await gmail.users.threads.get({
      userId: "me",
      id: threadId,
      format: "full"
    });

    const bodies =
      thread.data.messages?.map((message) => gmailMessageToEmailCard(message).body).filter(Boolean) ?? [];
    return normalizeEmailText(bodies.join("\n\n---\n\n")) || fallback;
  } catch {
    return fallback;
  }
}

function buildReplyRaw(email: EmailCard, body: string) {
  const headers = [
    `To: ${email.senderName} <${email.senderEmail}>`,
    `Subject: ${replySubject(email.subject)}`,
    email.messageIdHeader ? `In-Reply-To: ${email.messageIdHeader}` : "",
    email.referencesHeader ? `References: ${email.referencesHeader}` : "",
    "Content-Type: text/plain; charset=utf-8",
    "MIME-Version: 1.0"
  ].filter(Boolean);

  const message = `${headers.join("\r\n")}\r\n\r\n${body}`;
  return Buffer.from(message).toString("base64url");
}

function replySubject(subject: string) {
  return /^re:/i.test(subject) ? subject : `Re: ${subject}`;
}
