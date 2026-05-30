import type { AvailabilitySummary, EmailCard } from "@/lib/types";

const now = new Date("2026-05-29T16:30:00-07:00");

export const mockEmails: EmailCard[] = [
  {
    id: "mock-maya-1",
    threadId: "thread-maya-proposal",
    source: "mock",
    senderName: "Maya Chen",
    senderEmail: "maya@northstar.studio",
    recipients: ["you@inboxlens.dev"],
    externalRecipientCount: 1,
    subject: "Proposal feedback",
    receivedAt: new Date(now.getTime() - 22 * 60_000).toISOString(),
    snippet: "Could you take one more pass at the pricing section before Friday?",
    body:
      "Hey, thanks again for the quick feedback on v2. Could you take one more pass at the pricing section before Friday? I am especially wondering whether the enterprise tier feels too expensive. If you have notes tonight or tomorrow morning, that would be perfect.",
    threadText:
      "Maya sent proposal v2. You asked for clearer pricing. Maya now wants final feedback before Friday, especially on whether the enterprise tier feels too expensive.",
    unread: true,
    hasAttachments: true,
    insight: {
      relationship: "Client / proposal thread",
      intent: "Needs feedback",
      ask: "Review the pricing section and comment on whether the enterprise tier is too expensive.",
      deadline: "Friday",
      urgency: "high",
      suggestedAction: "Draft a quick acknowledgement and save pricing review for deep work.",
      summary:
        "Maya wants comments on the pricing section before Friday, especially whether the enterprise tier is too expensive.",
      threadSummary:
        "Three-email thread. Maya sent proposal v2, you asked for clearer pricing, and she now wants final feedback.",
      actionItems: ["Review enterprise pricing", "Send notes before Friday"],
      followUps: [
        {
          id: "maya-pricing-followup",
          label: "Send proposal pricing notes",
          due: "Friday",
          source: "email"
        }
      ],
      riskFlags: ["Commitment risk if promising a full review tonight"]
    }
  },
  {
    id: "mock-dan-1",
    threadId: "thread-dan-investor",
    source: "mock",
    senderName: "Dan Rivera",
    senderEmail: "dan@harbor.vc",
    recipients: ["you@inboxlens.dev", "ops@inboxlens.dev"],
    externalRecipientCount: 2,
    subject: "Can we meet next week?",
    receivedAt: new Date(now.getTime() - 81 * 60_000).toISOString(),
    snippet: "Would love to catch up Tuesday or Wednesday if your calendar allows.",
    body:
      "Great progress on the demo. Would love to catch up Tuesday or Wednesday if your calendar allows. Could you send a few times that work and include the latest traction notes?",
    threadText:
      "Dan has been following the project and wants a short investor catch-up next week. He asked for times and latest traction notes.",
    unread: true,
    hasAttachments: false,
    insight: {
      relationship: "Investor / warm intro",
      intent: "Scheduling request",
      ask: "Share availability for Tuesday or Wednesday and include latest traction notes.",
      deadline: "Next week",
      urgency: "medium",
      suggestedAction: "Use calendar-aware reply with two time windows.",
      summary:
        "Dan wants to meet next week and asks for Tuesday or Wednesday options plus traction notes.",
      threadSummary:
        "Dan is interested in the project and is asking for a short catch-up with updated traction context.",
      actionItems: ["Offer meeting windows", "Attach or summarize traction notes"],
      followUps: [
        {
          id: "dan-calendar-followup",
          label: "Send Tuesday or Wednesday availability",
          due: "Next week",
          source: "calendar"
        }
      ],
      riskFlags: ["Missing attachment risk if mentioning traction notes as attached"]
    }
  },
  {
    id: "mock-newsletter-1",
    threadId: "thread-newsletter",
    source: "mock",
    senderName: "Product Briefing",
    senderEmail: "digest@productbriefing.example",
    recipients: ["you@inboxlens.dev"],
    externalRecipientCount: 1,
    subject: "This week in AI interfaces",
    receivedAt: new Date(now.getTime() - 4 * 60 * 60_000).toISOString(),
    snippet: "Five links on spatial computing, agents, and wearable UX.",
    body:
      "This week: five links on spatial computing, agents, wearable UX, and new work on low-friction approval flows. No action needed.",
    threadText:
      "Newsletter digest with links about spatial computing, agents, and wearable UX. No direct ask.",
    unread: true,
    hasAttachments: false,
    insight: {
      relationship: "Newsletter",
      intent: "FYI",
      ask: "No action needed.",
      deadline: "None",
      urgency: "low",
      suggestedAction: "Ignore or save for later.",
      summary: "Newsletter with links about AI interfaces and wearable UX.",
      threadSummary: "Single newsletter. It contains useful context but no required response.",
      actionItems: [],
      followUps: [],
      riskFlags: []
    }
  }
];

export const mockAvailability: AvailabilitySummary = {
  mode: "mock",
  summary: "You appear free Tuesday after 2 PM and Wednesday morning.",
  slots: [
    { day: "Tuesday", label: "2:00 PM - 4:30 PM" },
    { day: "Wednesday", label: "9:30 AM - 11:30 AM" }
  ]
};
