import { describe, expect, it } from "vitest";
import { decodeBase64Url, getHeader, makeFallbackInsight, normalizeEmailText, parseDisplayName } from "@/lib/emailParser";

describe("email parser", () => {
  it("decodes Gmail base64url bodies", () => {
    expect(decodeBase64Url("SGVsbG8td29ybGQ")).toBe("Hello-world");
  });

  it("reads headers case-insensitively", () => {
    expect(getHeader([{ name: "Subject", value: "Proposal" }], "subject")).toBe("Proposal");
  });

  it("parses display names", () => {
    expect(parseDisplayName('"Maya Chen" <maya@example.com>')).toEqual({
      name: "Maya Chen",
      email: "maya@example.com"
    });
  });

  it("strips quoted replies and repeated whitespace", () => {
    expect(normalizeEmailText("Hi   there\n\n\nOn Friday, X wrote:\nold")).toBe("Hi there");
  });

  it("creates a decision-oriented fallback insight", () => {
    const insight = makeFallbackInsight("Could you review the pricing by Friday?", "Proposal");
    expect(insight.urgency).toBe("high");
    expect(insight.actionItems[0]).toContain("review");
  });
});
