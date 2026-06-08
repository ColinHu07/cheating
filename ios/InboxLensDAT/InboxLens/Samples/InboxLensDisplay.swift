/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import MWDATDisplay

enum SolverDisplay {
  static func frameQuestion(
    status: String,
    zoom: Double,
    onZoom1x: @escaping @Sendable () -> Void,
    onZoom2x: @escaping @Sendable () -> Void,
    onZoom3x: @escaping @Sendable () -> Void,
    onCapture: @escaping @Sendable () -> Void
  ) -> FlexBox {
    let zoomLabel = "\(Int(zoom.rounded()))x"

    return FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text("Frame question", style: .heading)
        Text(status, style: .body)
        Text("Zoom \(zoomLabel) selected. Center the question, then capture.", style: .meta, color: .secondary)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center, wrap: true) {
        Button(label: "1x", style: zoom == 1 ? .primary : .outline, onClick: onZoom1x)
        Button(label: "2x", style: zoom == 2 ? .primary : .outline, onClick: onZoom2x)
        Button(label: "3x", style: zoom == 3 ? .primary : .outline, onClick: onZoom3x)
        Button(label: "Capture", style: .primary, onClick: onCapture)
      }
    }
  }

  static func status(
    title: String,
    message: String
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text(title, style: .heading)
        Text(message, style: .body)
      }
      .padding(24)
      .background(.card)
    }
  }

  static func solutionCard(
    card: SolverDisplayCard,
    position: String,
    onPrevious: @escaping @Sendable () -> Void,
    onNext: @escaping @Sendable () -> Void,
    onRetake: @escaping @Sendable () -> Void
  ) -> FlexBox {
    FlexBox(direction: .column, spacing: 12) {
      FlexBox(direction: .column, spacing: 8) {
        Text(card.title, style: .heading)
        Text(card.body, style: .body)
        Text(position, style: .meta, color: .secondary)
      }
      .padding(24)
      .background(.card)

      FlexBox(direction: .row, spacing: 8, alignment: .center, crossAlignment: .center, wrap: true) {
        Button(label: "Back", iconName: .triangleLeftVerticalLine, onClick: onPrevious)
        Button(label: "Next", iconName: .triangleRightVerticalLine, onClick: onNext)
        Button(label: "Retake", onClick: onRetake)
      }
    }
  }
}
