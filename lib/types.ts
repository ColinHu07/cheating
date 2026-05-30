export type EmailSource = "mock" | "gmail";

export type Urgency = "low" | "medium" | "high";

export type DraftTone = "concise" | "warm" | "professional" | "founder" | "support";

export interface FollowUp {
  id: string;
  label: string;
  due?: string;
  source: "email" | "draft" | "calendar";
}

export interface SafetyWarning {
  id: string;
  check: "missing_attachment" | "harsh_tone" | "recipient_risk" | "unanswered_question" | "commitment_risk";
  severity: "info" | "warning" | "blocker";
  message: string;
}

export interface EmailInsight {
  relationship: string;
  intent: string;
  ask: string;
  deadline: string;
  urgency: Urgency;
  suggestedAction: string;
  summary: string;
  threadSummary: string;
  actionItems: string[];
  followUps: FollowUp[];
  riskFlags: string[];
}

export interface EmailCard {
  id: string;
  threadId: string;
  source: EmailSource;
  senderName: string;
  senderEmail: string;
  recipients: string[];
  externalRecipientCount: number;
  subject: string;
  receivedAt: string;
  snippet: string;
  body: string;
  threadText: string;
  unread: boolean;
  hasAttachments: boolean;
  messageIdHeader?: string;
  referencesHeader?: string;
  insight: EmailInsight;
}

export interface DraftResult {
  body: string;
  subject: string;
  warnings: SafetyWarning[];
  calendarNote?: string;
}

export interface GmailDraftResult {
  id: string;
  mode: "mock" | "gmail";
  message: string;
}

export interface AvailabilitySlot {
  day: string;
  label: string;
}

export interface AvailabilitySummary {
  mode: "mock" | "calendar";
  summary: string;
  slots: AvailabilitySlot[];
}

export interface EmailFeedResponse {
  source: EmailSource;
  configured: boolean;
  connected: boolean;
  note?: string;
  emails: EmailCard[];
}
