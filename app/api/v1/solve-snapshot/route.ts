import { NextRequest, NextResponse } from "next/server";
import { makeRecaptureResponse, preprocessSnapshot, SnapshotInputError, solveQuestionSnapshot } from "@/lib/questionSolver";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const image = form.get("image");

    if (!(image instanceof File)) {
      return NextResponse.json(makeRecaptureResponse("Upload a snapshot image using the multipart field named image."), { status: 400 });
    }

    const snapshot = await preprocessSnapshot(image);
    const result = await solveQuestionSnapshot(snapshot);

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof SnapshotInputError) {
      const status = error.message.includes("configured") ? 503 : 400;
      return NextResponse.json(makeRecaptureResponse(error.message), { status });
    }

    console.warn("Snapshot solve failed:", error);
    return NextResponse.json(
      {
        status: "error",
        request_id: crypto.randomUUID(),
        question: {
          text: "",
          subject: "other",
          problem_type: "backend error",
          visible_diagram_description: null,
          missing_or_unclear_parts: ["The solver backend could not process this snapshot."],
          confidence: 0
        },
        answer: {
          final: "",
          short_explanation: "The solver backend could not process this snapshot.",
          steps: [],
          confidence: 0,
          needs_human_review: true
        },
        display_cards: [
          {
            type: "error",
            title: "Could not solve",
            body: "Check backend, then center the full question and retake."
          }
        ]
      },
      { status: 500 }
    );
  }
}
