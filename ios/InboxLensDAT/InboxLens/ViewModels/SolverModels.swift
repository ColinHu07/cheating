import Foundation

enum SolverStatus: String, Codable, Sendable {
  case solved
  case recaptureNeeded = "recapture_needed"
  case blocked
  case error
}

struct SolverDisplayCard: Identifiable, Codable, Hashable, Sendable {
  var id: String { "\(type)-\(title)-\(body)" }
  let type: String
  let title: String
  let body: String
}

struct SolverQuestion: Codable, Hashable, Sendable {
  let text: String
  let subject: String
  let problemType: String
  let visibleDiagramDescription: String?
  let missingOrUnclearParts: [String]
  let confidence: Double

  enum CodingKeys: String, CodingKey {
    case text
    case subject
    case problemType = "problem_type"
    case visibleDiagramDescription = "visible_diagram_description"
    case missingOrUnclearParts = "missing_or_unclear_parts"
    case confidence
  }
}

struct SolverAnswer: Codable, Hashable, Sendable {
  let final: String
  let shortExplanation: String
  let steps: [String]
  let confidence: Double
  let needsHumanReview: Bool

  enum CodingKeys: String, CodingKey {
    case final
    case shortExplanation = "short_explanation"
    case steps
    case confidence
    case needsHumanReview = "needs_human_review"
  }
}

struct SolveSnapshotResponse: Codable, Hashable, Sendable {
  let status: SolverStatus
  let requestId: String
  let question: SolverQuestion?
  let answer: SolverAnswer?
  let displayCards: [SolverDisplayCard]
  let model: String?
  let latencyMs: Int?

  enum CodingKeys: String, CodingKey {
    case status
    case requestId = "request_id"
    case question
    case answer
    case displayCards = "display_cards"
    case model
    case latencyMs = "latency_ms"
  }
}

enum SolverPhase: Equatable {
  case idle
  case connecting
  case framing
  case capturing
  case uploading
  case solved
  case recaptureNeeded
  case blocked
  case error

  var label: String {
    switch self {
    case .idle:
      return "Idle"
    case .connecting:
      return "Connecting"
    case .framing:
      return "Frame question"
    case .capturing:
      return "Reading"
    case .uploading:
      return "Solving"
    case .solved:
      return "Solved"
    case .recaptureNeeded:
      return "Retake needed"
    case .blocked:
      return "Blocked"
    case .error:
      return "Error"
    }
  }
}
