import { describe, expect, it } from "vitest";
import { draftReply } from "@/lib/ai";
import { mockAvailability, mockEmails } from "@/lib/mockData";

describe("AI fallback", () => {
  it("drafts without an OpenAI key", async () => {
    const oldKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const result = await draftReply({
      email: mockEmails[0],
      instruction: "say I will review it tomorrow morning",
      tone: "warm",
      availability: mockAvailability
    });

    process.env.OPENAI_API_KEY = oldKey;
    expect(result.body).toContain("Maya");
    expect(result.subject).toBe("Re: Proposal feedback");
  });
});
