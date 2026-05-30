import type { EmailCard, SafetyWarning } from "@/lib/types";

const attachmentWords = /\b(attached|attachment|enclosed|included the file|see file)\b/i;
const harshWords = /\b(obviously|ridiculous|unacceptable|you failed|as i already said|clearly did not)\b/i;
const commitmentWords = /\b(i will|i'll|we will|we'll|promise|guarantee|deliver|send|finish|complete)\b/i;
const dateWords = /\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|by eod|next week)\b/i;
const sensitiveWords = /\b(pricing|budget|contract|salary|confidential|term sheet|legal)\b/i;

export function reviewDraftForSafety(email: EmailCard, draftBody: string): SafetyWarning[] {
  const warnings: SafetyWarning[] = [];

  if (attachmentWords.test(draftBody) && !email.hasAttachments) {
    warnings.push({
      id: "missing-attachment",
      check: "missing_attachment",
      severity: "warning",
      message: "You mentioned an attachment, but this draft does not attach a file."
    });
  }

  if (harshWords.test(draftBody)) {
    warnings.push({
      id: "harsh-tone",
      check: "harsh_tone",
      severity: "info",
      message: "This sounds more blunt than your usual reply style."
    });
  }

  if (email.externalRecipientCount > 1 && sensitiveWords.test(draftBody)) {
    warnings.push({
      id: "recipient-risk",
      check: "recipient_risk",
      severity: "warning",
      message: `This includes sensitive context and has ${email.externalRecipientCount} external recipients.`
    });
  }

  if (hasLikelyUnansweredQuestion(email.body, draftBody)) {
    warnings.push({
      id: "unanswered-question",
      check: "unanswered_question",
      severity: "info",
      message: "This may not answer one of the questions in the email."
    });
  }

  if (commitmentWords.test(draftBody) && dateWords.test(draftBody)) {
    warnings.push({
      id: "commitment-risk",
      check: "commitment_risk",
      severity: "info",
      message: "This draft creates a time-bound commitment."
    });
  }

  return warnings;
}

function hasLikelyUnansweredQuestion(emailBody: string, draftBody: string) {
  const questions = emailBody.match(/[^?]+\?/g) ?? [];
  if (questions.length === 0) return false;

  const draft = draftBody.toLowerCase();
  return questions.some((question) => {
    const keyTerms = question
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 4 && !["could", "would", "please", "about"].includes(word));

    if (keyTerms.length === 0) return false;
    const matched = keyTerms.filter((term) => draft.includes(term)).length;
    return matched === 0;
  });
}
