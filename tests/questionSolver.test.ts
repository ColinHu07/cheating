import { describe, expect, it } from "vitest";
import {
  MAX_SNAPSHOT_BYTES,
  getGeminiResponseJsonSchema,
  makeRecaptureResponse,
  normalizeDisplayCards,
  preprocessSnapshot,
  questionSolutionSchema,
  solveQuestionSnapshot,
  SnapshotInputError
} from "@/lib/questionSolver";

const solvedPayload = {
  status: "solved",
  question: {
    text: "Solve for x: 2x + 7 = 19",
    subject: "math",
    problem_type: "linear equation",
    visible_diagram_description: null,
    missing_or_unclear_parts: [],
    confidence: 0.96
  },
  answer: {
    final: "x = 6",
    short_explanation: "Subtract 7 from both sides, then divide by 2.",
    steps: ["2x + 7 = 19", "2x = 12", "x = 6"],
    confidence: 0.99,
    needs_human_review: false
  },
  display_cards: [
    { type: "answer", title: "Answer", body: "x = 6" },
    { type: "explanation", title: "Why", body: "Subtract 7 from both sides, then divide by 2." },
    { type: "steps", title: "Steps", body: "2x + 7 = 19\n2x = 12\nx = 6" }
  ]
};

describe("question solver", () => {
  it("accepts solved Gemini JSON", () => {
    const parsed = questionSolutionSchema.parse(solvedPayload);
    expect(parsed.answer.final).toBe("x = 6");
  });

  it("keeps display cards within wearable limits", () => {
    const parsed = {
      ...solvedPayload,
      display_cards: [
        { type: "answer", title: "A very long answer card title", body: "a".repeat(300) },
        { type: "explanation", title: "Why", body: "b".repeat(300) },
        { type: "steps", title: "Steps", body: "c".repeat(300) }
      ]
    } as never;

    const cards = normalizeDisplayCards(parsed);
    expect(cards).toHaveLength(3);
    expect(cards[0].title.length).toBeLessThanOrEqual(20);
    expect(cards[0].body.length).toBeLessThanOrEqual(180);
  });

  it("builds a display-friendly recapture response", () => {
    const response = makeRecaptureResponse("The image is blurry. Move closer and retake.");
    expect(response.status).toBe("recapture_needed");
    expect(response.display_cards[0].title).toBe("Try again");
  });

  it("passes Gemini a flat response schema without a top-level ref", () => {
    const schema = getGeminiResponseJsonSchema() as Record<string, unknown>;
    expect(schema.$ref).toBeUndefined();
    expect(schema.type).toBe("object");
    expect(schema.properties).toBeTruthy();
  });

  it("can solve through a mocked Gemini Flash call", async () => {
    const oldModel = process.env.GEMINI_MODEL;
    delete process.env.GEMINI_MODEL;
    let requestedModel = "";

    const result = await solveQuestionSnapshot(
      {
        data: Buffer.from("fake-image"),
        mimeType: "image/jpeg",
        width: 100,
        height: 100
      },
      {
        generateContent: async (params) => {
          requestedModel = params.model;
          return { text: JSON.stringify(solvedPayload) } as never;
        }
      }
    );

    if (oldModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = oldModel;
    }
    expect(result.status).toBe("solved");
    expect(requestedModel).toBe("gemini-3.5-flash");
    expect(result.display_cards[0].body).toBe("x = 6");
  });

  it("rejects malformed Gemini JSON", async () => {
    await expect(
      solveQuestionSnapshot(
        {
          data: Buffer.from("fake-image"),
          mimeType: "image/jpeg"
        },
        {
          generateContent: async () => ({ text: "not json" }) as never
        }
      )
    ).rejects.toThrow("Gemini response did not contain JSON");
  });

  it("rejects non-image uploads before model calls", async () => {
    const file = new File(["hello"], "question.txt", { type: "text/plain" });
    await expect(preprocessSnapshot(file)).rejects.toBeInstanceOf(SnapshotInputError);
  });

  it("rejects oversized image uploads before model calls", async () => {
    const file = new File([new Uint8Array(MAX_SNAPSHOT_BYTES + 1)], "question.jpg", { type: "image/jpeg" });
    await expect(preprocessSnapshot(file)).rejects.toBeInstanceOf(SnapshotInputError);
  });
});
