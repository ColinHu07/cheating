import OpenAI from "openai";
import type { AvailabilitySummary, DraftResult, DraftTone, EmailCard, EmailInsight } from "@/lib/types";
import { makeFallbackInsight } from "@/lib/emailParser";
import { reviewDraftForSafety } from "@/lib/safety";

const insightSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "relationship",
    "intent",
    "ask",
    "deadline",
    "urgency",
    "suggestedAction",
    "summary",
    "threadSummary",
    "actionItems",
    "followUps",
    "riskFlags"
  ],
  properties: {
    relationship: { type: "string" },
    intent: { type: "string" },
    ask: { type: "string" },
    deadline: { type: "string" },
    urgency: { type: "string", enum: ["low", "medium", "high"] },
    suggestedAction: { type: "string" },
    summary: { type: "string" },
    threadSummary: { type: "string" },
    actionItems: { type: "array", items: { type: "string" } },
    followUps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "label", "source"],
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          due: { type: "string" },
          source: { type: "string", enum: ["email", "draft", "calendar"] }
        }
      }
    },
    riskFlags: { type: "array", items: { type: "string" } }
  }
};

const draftSchema = {
  type: "object",
  additionalProperties: false,
  required: ["body", "subject"],
  properties: {
    body: { type: "string" },
    subject: { type: "string" }
  }
};

export async function analyzeEmail(email: Pick<EmailCard, "senderName" | "senderEmail" | "subject" | "body" | "threadText">): Promise<EmailInsight> {
  const client = getOpenAIClient();
  if (!client) return makeFallbackInsight(email.threadText || email.body, email.subject);

  try {
    const completion = await client.chat.completions.create({
      model: getModel(),
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You turn email into a glasses-first decision card. Extract the actual ask, urgency, deadline, safety risks, and follow-ups. Be compact and concrete."
        },
        {
          role: "user",
          content: [
            `Sender: ${email.senderName} <${email.senderEmail}>`,
            `Subject: ${email.subject}`,
            "Thread:",
            clip(email.threadText || email.body, 8000)
          ].join("\n")
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "email_insight",
          strict: true,
          schema: insightSchema
        }
      } as never
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return makeFallbackInsight(email.threadText || email.body, email.subject);
    return JSON.parse(content) as EmailInsight;
  } catch (error) {
    console.warn("Falling back to local email insight:", error);
    return makeFallbackInsight(email.threadText || email.body, email.subject);
  }
}

export async function draftReply(params: {
  email: EmailCard;
  instruction: string;
  tone: DraftTone;
  availability?: AvailabilitySummary;
}): Promise<DraftResult> {
  const { email, instruction, tone, availability } = params;
  const client = getOpenAIClient();

  if (!client) {
    const body = fallbackDraft(email, instruction, tone, availability);
    return {
      body,
      subject: replySubject(email.subject),
      warnings: reviewDraftForSafety(email, body),
      calendarNote: availability?.summary
    };
  }

  try {
    const completion = await client.chat.completions.create({
      model: getModel(),
      temperature: 0.35,
      messages: [
        {
          role: "system",
          content:
            "You draft short email replies from spoken intent. Preserve user intent, do not invent facts, and do not send. Keep it natural, specific, and approval-ready."
        },
        {
          role: "user",
          content: [
            `Tone: ${tone}`,
            `Reply instruction: ${instruction}`,
            `Recipient: ${email.senderName} <${email.senderEmail}>`,
            `Subject: ${email.subject}`,
            `Email ask: ${email.insight.ask}`,
            `Thread summary: ${email.insight.threadSummary}`,
            availability ? `Availability: ${availability.summary}` : "",
            "Original email:",
            clip(email.body, 6000)
          ].filter(Boolean).join("\n")
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "reply_draft",
          strict: true,
          schema: draftSchema
        }
      } as never
    });

    const content = completion.choices[0]?.message?.content;
    const parsed = content ? (JSON.parse(content) as { body: string; subject: string }) : null;
    const body = parsed?.body?.trim() || fallbackDraft(email, instruction, tone, availability);
    return {
      body,
      subject: parsed?.subject?.trim() || replySubject(email.subject),
      warnings: reviewDraftForSafety(email, body),
      calendarNote: availability?.summary
    };
  } catch (error) {
    console.warn("Falling back to local draft:", error);
    const body = fallbackDraft(email, instruction, tone, availability);
    return {
      body,
      subject: replySubject(email.subject),
      warnings: reviewDraftForSafety(email, body),
      calendarNote: availability?.summary
    };
  }
}

export async function refineDraft(params: {
  email: EmailCard;
  draftBody: string;
  instruction: "warmer" | "shorter" | "professional" | "apology" | "custom";
  customInstruction?: string;
}): Promise<DraftResult> {
  const { email, draftBody, instruction, customInstruction } = params;
  const client = getOpenAIClient();
  const editInstruction = customInstruction || presetInstruction(instruction);

  if (!client) {
    const body = fallbackRefine(draftBody, instruction);
    return {
      body,
      subject: replySubject(email.subject),
      warnings: reviewDraftForSafety(email, body)
    };
  }

  try {
    const completion = await client.chat.completions.create({
      model: getModel(),
      temperature: 0.25,
      messages: [
        {
          role: "system",
          content:
            "Revise an email draft for a user. Keep the meaning intact, avoid inventing facts, and keep it ready for preview approval."
        },
        {
          role: "user",
          content: [
            `Edit: ${editInstruction}`,
            `Recipient: ${email.senderName}`,
            `Original ask: ${email.insight.ask}`,
            "Draft:",
            draftBody
          ].join("\n")
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "revised_draft",
          strict: true,
          schema: draftSchema
        }
      } as never
    });

    const content = completion.choices[0]?.message?.content;
    const parsed = content ? (JSON.parse(content) as { body: string; subject: string }) : null;
    const body = parsed?.body?.trim() || fallbackRefine(draftBody, instruction);

    return {
      body,
      subject: parsed?.subject?.trim() || replySubject(email.subject),
      warnings: reviewDraftForSafety(email, body)
    };
  } catch (error) {
    console.warn("Falling back to local refinement:", error);
    const body = fallbackRefine(draftBody, instruction);
    return {
      body,
      subject: replySubject(email.subject),
      warnings: reviewDraftForSafety(email, body)
    };
  }
}

function getOpenAIClient() {
  if (!process.env.OPENAI_API_KEY) return null;
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function getModel() {
  return process.env.OPENAI_MODEL || "gpt-4.1-mini";
}

function clip(input: string, max: number) {
  return input.length > max ? `${input.slice(0, max)}\n[truncated]` : input;
}

function replySubject(subject: string) {
  return /^re:/i.test(subject) ? subject : `Re: ${subject}`;
}

function fallbackDraft(email: EmailCard, instruction: string, tone: DraftTone, availability?: AvailabilitySummary) {
  const greeting = `Hey ${email.senderName.split(" ")[0] || email.senderName},`;
  const useAvailability = /\b(schedule|meet|calendar|available|availability|free|tuesday|wednesday|thursday|friday|next week)\b/i.test(
    `${email.insight.intent} ${email.insight.ask} ${instruction}`
  );
  const availabilityLine = useAvailability && availability?.slots.length
    ? `I am free ${availability.slots.map((slot) => `${slot.day} ${slot.label}`).join(" or ")}.`
    : "";
  const askLine = cleanSpokenIntent(instruction) || "Thanks for the note. I will take a look and follow up shortly.";
  const toneCloser = tone === "professional" ? "Best," : "Thanks,";
  return [greeting, "", sentenceCase(askLine), availabilityLine, "", toneCloser].filter((line) => line !== "").join("\n");
}

function fallbackRefine(body: string, instruction: "warmer" | "shorter" | "professional" | "apology" | "custom") {
  if (instruction === "shorter") {
    return body
      .split("\n")
      .filter((line) => line.trim())
      .slice(0, 4)
      .join("\n");
  }

  if (instruction === "apology" && !/\bsorry|apolog/i.test(body)) {
    return body.replace(/\n\n/, "\n\nSorry for the delay here. ");
  }

  if (instruction === "professional") {
    return body.replace(/^Hey /, "Hi ").replace(/\nThanks,$/, "\nBest,");
  }

  if (instruction === "warmer") {
    return body.replace(/\n\n/, "\n\nReally appreciate you sending this over. ");
  }

  return body;
}

function presetInstruction(instruction: "warmer" | "shorter" | "professional" | "apology" | "custom") {
  switch (instruction) {
    case "warmer":
      return "Make the reply warmer and more appreciative.";
    case "shorter":
      return "Make the reply shorter while preserving the ask.";
    case "professional":
      return "Make the reply more polished and professional.";
    case "apology":
      return "Add a brief apology where natural.";
    default:
      return "Revise the draft according to the user's custom instruction.";
  }
}

function sentenceCase(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return trimmed;
  return `${trimmed[0].toUpperCase()}${trimmed.slice(1)}`;
}

function cleanSpokenIntent(input: string) {
  let text = input.trim();
  if (!text || /^no reply needed/i.test(text)) return "Thanks for the update.";

  if (/share my availability/i.test(text)) {
    return "Happy to find a time that works.";
  }

  text = text
    .replace(/^tell (him|her|them|maya|dan|the sender)\s+/i, "")
    .replace(/^say\s+/i, "")
    .replace(/^draft a reply saying\s+/i, "")
    .replace(/^acknowledge this and say\s+/i, "thanks for sending this over. ")
    .replace(/^acknowledge\s+/i, "thanks for sending this over. ");

  text = text.replace(/\bi can\b/i, "I can").replace(/\bi will\b/i, "I will").replace(/\bi'll\b/i, "I'll");
  return text.endsWith(".") || text.endsWith("!") || text.endsWith("?") ? text : `${text}.`;
}
