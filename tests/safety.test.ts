import { describe, expect, it } from "vitest";
import { reviewDraftForSafety } from "@/lib/safety";
import { mockEmails } from "@/lib/mockData";

describe("draft safety checks", () => {
  it("warns about missing attachments", () => {
    const email = { ...mockEmails[1], hasAttachments: false };
    const warnings = reviewDraftForSafety(email, "I attached the latest traction notes.");
    expect(warnings.some((warning) => warning.check === "missing_attachment")).toBe(true);
  });

  it("warns about sensitive context with multiple external recipients", () => {
    const warnings = reviewDraftForSafety(mockEmails[1], "The pricing and contract terms look good.");
    expect(warnings.some((warning) => warning.check === "recipient_risk")).toBe(true);
  });

  it("warns about dated commitments", () => {
    const warnings = reviewDraftForSafety(mockEmails[0], "I will send the full review by Friday.");
    expect(warnings.some((warning) => warning.check === "commitment_risk")).toBe(true);
  });
});
