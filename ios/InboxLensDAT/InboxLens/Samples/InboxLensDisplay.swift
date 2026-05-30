/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

//
// InboxLensDisplay.swift
//
// Display-native InboxLens screens. These mirror the sample app's FlexBox
// approach, but render email decisions instead of tutorial content.
//

import MWDATDisplay

enum InboxLensDisplay {
  static func triageCard(
    email: InboxEmail,
    onSummarize: @escaping @Sendable () -> Void,
    onReply: @escaping @Sendable () -> Void,
    onLater: @escaping @Sendable () -> Void,
    onIgnore: @escaping @Sendable () -> Void,
    onNext: @escaping @Sendable () -> Void
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 6) {
        Text(email.senderName, style: .heading)
        Text(email.relationship, style: .meta, color: .secondary)
        Text(email.subject, style: .body)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .column, spacing: 6) {
        Text("What they want", style: .meta, color: .secondary)
        Text(email.ask, style: .body)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center) {
        fact(label: "Intent", value: email.intent)
        fact(label: "Deadline", value: email.deadline)
        fact(label: "Urgency", value: email.urgency.label)
      }

      FlexBox(direction: .column, spacing: 6) {
        Text("Suggested action", style: .meta, color: .secondary)
        Text(email.suggestedAction, style: .body)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center, wrap: true) {
        Button(label: "Summarize", onClick: onSummarize)
        Button(label: "Reply", onClick: onReply)
        Button(label: "Later", onClick: onLater)
        Button(label: "Ignore", onClick: onIgnore)
        Button(label: "Next", iconName: .triangleRightVerticalLine, onClick: onNext)
      }
    }
  }

  static func summaryCard(
    email: InboxEmail,
    onBack: @escaping @Sendable () -> Void,
    onReply: @escaping @Sendable () -> Void
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text("Thread summary", style: .meta, color: .secondary)
        Text(email.threadSummary, style: .body)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .column, spacing: 8) {
        Text("Action items", style: .meta, color: .secondary)
        if email.actionItems.isEmpty {
          Text("No action needed.", style: .body)
        } else {
          for item in email.actionItems {
            Text("- \(item)", style: .body)
          }
        }
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center) {
        Button(label: "Back", iconName: .triangleLeftVerticalLine, onClick: onBack)
        Button(label: "Reply", onClick: onReply)
      }
    }
  }

  static func draftPreview(
    email: InboxEmail,
    draft: DraftPreview,
    onSave: @escaping @Sendable () -> Void,
    onWarmer: @escaping @Sendable () -> Void,
    onShorter: @escaping @Sendable () -> Void,
    onBack: @escaping @Sendable () -> Void
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text("Draft to \(email.senderName)", style: .meta, color: .secondary)
        Text(draft.body, style: .body)
      }
      .padding(24)
      .background(.card)

      if let warning = draft.warnings.first {
        FlexBox(direction: .column, spacing: 6) {
          Text("Check before saving", style: .meta, color: .secondary)
          Text(warning.message, style: .body)
        }
        .padding(24)
        .background(.card)
      }

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center, wrap: true) {
        Button(label: "Save draft", style: .primary, iconName: .checkmark, onClick: onSave)
        Button(label: "Warmer", onClick: onWarmer)
        Button(label: "Shorter", onClick: onShorter)
        Button(label: "Back", iconName: .triangleLeftVerticalLine, onClick: onBack)
      }
    }
  }

  static func followUps(
    items: [FollowUpItem],
    onBack: @escaping @Sendable () -> Void
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text("Follow-ups", style: .heading)
        if items.isEmpty {
          Text("No follow-ups to track.", style: .body)
        } else {
          for item in items {
            Text("\(item.label) \(item.due)", style: .body)
          }
        }
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center) {
        Button(label: "Back", iconName: .triangleLeftVerticalLine, onClick: onBack)
      }
    }
  }

  static func confirmation(
    title: String,
    message: String,
    onBack: @escaping @Sendable () -> Void
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text(title, style: .heading)
        Text(message, style: .body)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center) {
        Button(label: "Back to inbox", iconName: .triangleLeftVerticalLine, onClick: onBack)
      }
    }
  }

  private static func fact(label: String, value: String) -> FlexBox {
    FlexBox(direction: .column, spacing: 4) {
      Text(label, style: .meta, color: .secondary)
      Text(value, style: .body)
    }
    .padding(18)
    .background(.card)
    .flexGrow(1)
  }
}
