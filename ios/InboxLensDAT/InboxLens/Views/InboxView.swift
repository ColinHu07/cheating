/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

//
// InboxView.swift
//
// Phone-side control surface for InboxLens. The glasses receive compact
// decision cards; the phone keeps richer queue, draft, and safety controls.
//

import Observation
import SwiftUI

// MARK: - Models

enum EmailUrgency: String, Sendable {
  case low
  case medium
  case high

  var color: Color {
    switch self {
    case .low:
      return .green
    case .medium:
      return .orange
    case .high:
      return .red
    }
  }

  var label: String {
    switch self {
    case .low:
      return "Low"
    case .medium:
      return "Medium"
    case .high:
      return "High"
    }
  }
}

enum EmailStatus: String, Sendable {
  case active
  case later
  case ignored
  case drafted
}

struct FollowUpItem: Identifiable, Hashable, Sendable {
  let id: String
  let label: String
  let due: String
}

struct DraftWarning: Identifiable, Hashable, Sendable {
  let id: String
  let message: String
}

struct DraftPreview: Identifiable, Hashable, Sendable {
  let id: String
  let subject: String
  let body: String
  let warnings: [DraftWarning]
}

enum DraftRefinement {
  case warmer
  case shorter
}

struct InboxEmail: Identifiable, Hashable, Sendable {
  let id: String
  let senderName: String
  let senderEmail: String
  let subject: String
  let relationship: String
  let intent: String
  let ask: String
  let deadline: String
  let urgency: EmailUrgency
  let summary: String
  let threadSummary: String
  let suggestedAction: String
  let actionItems: [String]
  let followUps: [FollowUpItem]
  let hasAttachments: Bool
  let externalRecipientCount: Int
  let receivedAt: String
  var status: EmailStatus

  var statusLabel: String {
    switch status {
    case .active:
      return receivedAt
    case .later:
      return "later"
    case .ignored:
      return "ignored"
    case .drafted:
      return "drafted"
    }
  }
}

@Observable
@MainActor
final class InboxLensStore {
  var emails: [InboxEmail]
  var selectedEmailID: String?
  var replyInstruction: String = "Acknowledge this and say I will follow up soon."
  var selectedTone: String = "Warm"
  var draftByEmailID: [String: DraftPreview] = [:]
  var latestDraft: DraftPreview?

  let availabilitySummary = "I am free Tuesday after 2 PM or Wednesday morning."

  init() {
    self.emails = InboxLensStore.mockEmails
    self.selectedEmailID = self.emails.first?.id
  }

  init(emails: [InboxEmail]) {
    self.emails = emails
    self.selectedEmailID = emails.first?.id
  }

  var visibleEmails: [InboxEmail] {
    emails.filter { $0.status != .ignored }
  }

  var selectedEmail: InboxEmail? {
    if let selectedEmailID, let email = emails.first(where: { $0.id == selectedEmailID }) {
      return email
    }
    return visibleEmails.first
  }

  var selectedDraft: DraftPreview? {
    guard let selectedEmail else { return nil }
    return draftByEmailID[selectedEmail.id]
  }

  var followUps: [FollowUpItem] {
    emails.flatMap(\.followUps)
  }

  func select(_ email: InboxEmail) {
    selectedEmailID = email.id
    replyInstruction = defaultInstruction(for: email)
  }

  func selectNext(after email: InboxEmail) -> InboxEmail? {
    let queue = visibleEmails
    guard !queue.isEmpty else {
      selectedEmailID = nil
      return nil
    }

    guard let index = queue.firstIndex(where: { $0.id == email.id }) else {
      selectedEmailID = queue.first?.id
      return queue.first
    }

    let nextIndex = min(index + 1, queue.count - 1)
    let next = queue[nextIndex]
    selectedEmailID = next.id
    replyInstruction = defaultInstruction(for: next)
    return next
  }

  func markLater(_ email: InboxEmail) {
    update(email) { $0.status = .later }
  }

  func markIgnored(_ email: InboxEmail) {
    update(email) { $0.status = .ignored }
  }

  func generateDraft(for email: InboxEmail) -> DraftPreview {
    let body = draftBody(for: email, instruction: replyInstruction)
    let draft = DraftPreview(
      id: "draft-\(email.id)",
      subject: replySubject(email.subject),
      body: body,
      warnings: safetyWarnings(for: email, draftBody: body)
    )
    draftByEmailID[email.id] = draft
    latestDraft = draft
    return draft
  }

  func refineDraft(
    _ draft: DraftPreview,
    for email: InboxEmail,
    refinement: DraftRefinement
  ) -> DraftPreview {
    let body: String
    switch refinement {
    case .warmer:
      body = draft.body.replacingOccurrences(
        of: "\n\n",
        with: "\n\nReally appreciate you sending this over. ",
        options: [],
        range: draft.body.range(of: "\n\n")
      )
    case .shorter:
      body = draft.body
        .split(separator: "\n")
        .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        .prefix(4)
        .joined(separator: "\n")
    }

    let revised = DraftPreview(
      id: draft.id,
      subject: draft.subject,
      body: body,
      warnings: safetyWarnings(for: email, draftBody: body)
    )
    draftByEmailID[email.id] = revised
    latestDraft = revised
    return revised
  }

  func saveDraft(_ draft: DraftPreview, for email: InboxEmail) {
    draftByEmailID[email.id] = draft
    latestDraft = draft
    update(email) { $0.status = .drafted }
  }

  private func update(_ email: InboxEmail, mutate: (inout InboxEmail) -> Void) {
    guard let index = emails.firstIndex(where: { $0.id == email.id }) else { return }
    mutate(&emails[index])
  }

  private func draftBody(for email: InboxEmail, instruction: String) -> String {
    let firstName = email.senderName.split(separator: " ").first.map(String.init) ?? email.senderName
    var cleaned = instruction
      .replacingOccurrences(of: "Acknowledge this and say ", with: "Thanks for sending this over. ")
      .replacingOccurrences(of: "Tell them ", with: "")
      .trimmingCharacters(in: .whitespacesAndNewlines)

    if cleaned.isEmpty || cleaned.localizedCaseInsensitiveContains("no reply needed") {
      cleaned = "Thanks for the update."
    }

    if isScheduling(email: email, instruction: instruction) {
      cleaned = "Happy to find a time that works. \(availabilitySummary)"
    }

    if !cleaned.hasSuffix(".") && !cleaned.hasSuffix("!") && !cleaned.hasSuffix("?") {
      cleaned.append(".")
    }

    let closer = selectedTone == "Professional" ? "Best," : "Thanks,"
    return "Hey \(firstName),\n\n\(cleaned)\n\n\(closer)"
  }

  private func safetyWarnings(for email: InboxEmail, draftBody: String) -> [DraftWarning] {
    let text = draftBody.lowercased()
    var warnings: [DraftWarning] = []

    if text.contains("attach") && !email.hasAttachments {
      warnings.append(DraftWarning(id: "attachment", message: "You mentioned an attachment, but no file is attached."))
    }

    if email.externalRecipientCount > 1 && (text.contains("pricing") || text.contains("contract")) {
      warnings.append(DraftWarning(id: "recipient", message: "This includes sensitive context and multiple external recipients."))
    }

    if (text.contains("i will") || text.contains("i'll")) &&
      (text.contains("today") || text.contains("tomorrow") || text.contains("friday")) {
      warnings.append(DraftWarning(id: "commitment", message: "This draft creates a time-bound commitment."))
    }

    if isScheduling(email: email, instruction: email.ask) && !text.contains("free") {
      warnings.append(DraftWarning(id: "availability", message: "This may not answer the scheduling question."))
    }

    return warnings
  }

  private func replySubject(_ subject: String) -> String {
    subject.lowercased().hasPrefix("re:") ? subject : "Re: \(subject)"
  }

  private func defaultInstruction(for email: InboxEmail) -> String {
    isScheduling(email: email, instruction: email.ask)
      ? "Share my availability and ask what works best."
      : "Acknowledge this and say I will follow up soon."
  }

  private func isScheduling(email: InboxEmail, instruction: String) -> Bool {
    let text = "\(email.intent) \(email.ask) \(instruction)".lowercased()
    return text.contains("meet") ||
      text.contains("schedule") ||
      text.contains("available") ||
      text.contains("availability") ||
      text.contains("calendar") ||
      text.contains("free")
  }

  nonisolated static let mockEmails: [InboxEmail] = [
    InboxEmail(
      id: "maya-proposal",
      senderName: "Maya Chen",
      senderEmail: "maya@northstar.studio",
      subject: "Proposal feedback",
      relationship: "Client / proposal thread",
      intent: "Needs feedback",
      ask: "Review the pricing section and comment on whether the enterprise tier is too expensive.",
      deadline: "Friday",
      urgency: .high,
      summary: "Maya wants comments on the pricing section before Friday.",
      threadSummary: "Three-email thread. Maya sent proposal v2, you asked for clearer pricing, and she now wants final feedback.",
      suggestedAction: "Reply now or save pricing review for deep work.",
      actionItems: ["Review enterprise pricing", "Send notes before Friday"],
      followUps: [
        FollowUpItem(id: "maya-pricing", label: "Send proposal pricing notes", due: "Friday")
      ],
      hasAttachments: true,
      externalRecipientCount: 1,
      receivedAt: "4:08 PM",
      status: .active
    ),
    InboxEmail(
      id: "dan-meeting",
      senderName: "Dan Rivera",
      senderEmail: "dan@harbor.vc",
      subject: "Can we meet next week?",
      relationship: "Investor / warm intro",
      intent: "Scheduling request",
      ask: "Share availability for Tuesday or Wednesday and include latest traction notes.",
      deadline: "Next week",
      urgency: .medium,
      summary: "Dan wants to meet next week and asks for time options plus traction notes.",
      threadSummary: "Dan is interested in the project and is asking for a short catch-up with updated traction context.",
      suggestedAction: "Use a calendar-aware reply with two time windows.",
      actionItems: ["Offer meeting windows", "Mention traction notes"],
      followUps: [
        FollowUpItem(id: "dan-calendar", label: "Send Tuesday or Wednesday availability", due: "Next week")
      ],
      hasAttachments: false,
      externalRecipientCount: 2,
      receivedAt: "3:09 PM",
      status: .active
    ),
    InboxEmail(
      id: "product-briefing",
      senderName: "Product Briefing",
      senderEmail: "digest@productbriefing.example",
      subject: "This week in AI interfaces",
      relationship: "Newsletter",
      intent: "FYI",
      ask: "No action needed.",
      deadline: "None",
      urgency: .low,
      summary: "Newsletter with links about AI interfaces and wearable UX.",
      threadSummary: "Single newsletter. It contains useful context but no required response.",
      suggestedAction: "Ignore or save for later.",
      actionItems: [],
      followUps: [],
      hasAttachments: false,
      externalRecipientCount: 1,
      receivedAt: "12:30 PM",
      status: .active
    ),
  ]
}

// MARK: - Inbox View

struct InboxView: View {
  @Bindable var store: InboxLensStore
  var displayViewModel: DisplayViewModel

  var body: some View {
    List {
      heroSection
      queueSection
      if let email = store.selectedEmail {
        decisionSection(email)
        replySection(email)
        followUpSection
      }
    }
    .navigationTitle("InboxLens")
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        SwiftUI.Button {
          Task { await displayViewModel.sendCurrentTriage() }
        } label: {
          Image(systemName: "eyeglasses")
        }
        .disabled(store.selectedEmail == nil)
      }
    }
  }

  private var heroSection: some View {
    Section {
      VStack(alignment: .leading, spacing: 10) {
        Label("Glasses-first email decisions", systemImage: "eyeglasses")
          .font(.headline)
        Text("Triage unread email into asks, deadlines, drafts, and follow-ups without turning the glasses into a full inbox.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
      .padding(.vertical, 6)
    }
  }

  private var queueSection: some View {
    Section("Unread queue") {
      ForEach(store.emails) { email in
        SwiftUI.Button {
          store.select(email)
        } label: {
          HStack(spacing: 12) {
            Circle()
              .fill(email.urgency.color)
              .frame(width: 10, height: 10)

            VStack(alignment: .leading, spacing: 3) {
              Text(email.senderName)
                .font(.headline)
                .foregroundStyle(.primary)
              Text(email.subject)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }

            Spacer()

            Text(email.statusLabel)
              .font(.caption.weight(.semibold))
              .foregroundStyle(email.status == .active ? .secondary : .green)
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(store.selectedEmail?.id == email.id ? Color.inboxLensSoft : nil)
      }
    }
  }

  private func decisionSection(_ email: InboxEmail) -> some View {
    Section("Decision card") {
      VStack(alignment: .leading, spacing: 12) {
        Label(email.relationship, systemImage: "person.text.rectangle")
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(.secondary)

        Text(email.ask)
          .font(.title3.weight(.semibold))

        HStack {
          metric("Intent", email.intent)
          metric("Deadline", email.deadline)
          metric("Urgency", email.urgency.label)
        }

        Text(email.suggestedAction)
          .font(.subheadline)
          .foregroundStyle(.secondary)

        HStack {
          SwiftUI.Button("Send to Glasses") {
            Task { await displayViewModel.sendTriage(email) }
          }
          .buttonStyle(.borderedProminent)

          SwiftUI.Button("Summary") {
            Task { await displayViewModel.sendSummary(email) }
          }
          .buttonStyle(.bordered)
        }
      }
      .padding(.vertical, 6)
    }
  }

  private func replySection(_ email: InboxEmail) -> some View {
    Section("Reply draft") {
      Picker("Tone", selection: $store.selectedTone) {
        Text("Warm").tag("Warm")
        Text("Concise").tag("Concise")
        Text("Professional").tag("Professional")
      }
      .pickerStyle(.segmented)

      TextEditor(text: $store.replyInstruction)
        .frame(minHeight: 90)

      HStack {
        SwiftUI.Button {
          let draft = store.generateDraft(for: email)
          Task { await displayViewModel.sendDraftPreview(email: email, draft: draft) }
        } label: {
          Label("Draft", systemImage: "arrowshape.turn.up.left")
        }
        .buttonStyle(.borderedProminent)

        if let draft = store.selectedDraft {
          SwiftUI.Button {
            store.saveDraft(draft, for: email)
            Task { await displayViewModel.sendDraftPreview(email: email, draft: draft) }
          } label: {
            Label("Save only", systemImage: "tray.and.arrow.down")
          }
          .buttonStyle(.bordered)
        }
      }

      if let draft = store.selectedDraft {
        VStack(alignment: .leading, spacing: 8) {
          Text(draft.body)
            .font(.body)
          if draft.warnings.isEmpty {
            Label("No draft warnings", systemImage: "checkmark.shield")
              .foregroundStyle(.green)
          } else {
            ForEach(draft.warnings) { warning in
              Label(warning.message, systemImage: "exclamationmark.triangle")
                .foregroundStyle(.orange)
            }
          }
        }
        .padding(.vertical, 6)
      }
    }
  }

  private var followUpSection: some View {
    Section("Follow-ups") {
      if store.followUps.isEmpty {
        Text("No follow-ups to track.")
          .foregroundStyle(.secondary)
      } else {
        ForEach(store.followUps) { item in
          HStack {
            Text(item.label)
            Spacer()
            Text(item.due)
              .foregroundStyle(.secondary)
          }
        }

        SwiftUI.Button {
          Task { await displayViewModel.sendFollowUps() }
        } label: {
          Label("Send follow-ups to Glasses", systemImage: "calendar.badge.clock")
        }
      }
    }
  }

  private func metric(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(label.uppercased())
        .font(.caption2.weight(.bold))
        .foregroundStyle(.secondary)
      Text(value)
        .font(.subheadline.weight(.semibold))
        .lineLimit(2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(10)
    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12))
  }
}

private extension Color {
  static let inboxLensSoft = Color(red: 0.86, green: 0.94, blue: 0.91)
}
