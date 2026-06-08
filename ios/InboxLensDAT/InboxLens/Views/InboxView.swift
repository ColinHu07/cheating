/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import SwiftUI

struct SolverView: View {
  @Bindable var solver: SolverViewModel
  @State private var isFramingPreviewPresented = false

  var body: some View {
    List {
      heroSection
      backendSection
      sessionSection
      previewSection
      resultSection
    }
    .navigationTitle("Question Solver")
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        SwiftUI.Button {
          Task { await solver.startSolverSession() }
        } label: {
          Image(systemName: "eyeglasses")
        }
      }
    }
    .fullScreenCover(isPresented: $isFramingPreviewPresented) {
      FramingPreviewView(solver: solver)
    }
  }

  private var heroSection: some View {
    Section {
      VStack(alignment: .leading, spacing: 10) {
        Label("Study helper for Meta glasses", systemImage: "sparkles")
          .font(.headline)
        Text("Frame a full question, pinch capture, and Gemini returns tiny Answer, Why, and Steps cards.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
        Text("Do not use this where AI help or photography is prohibited.")
          .font(.footnote.weight(.semibold))
          .foregroundStyle(.orange)
      }
      .padding(.vertical, 6)
    }
  }

  private var backendSection: some View {
    Section("Local backend") {
      TextField(
        "http://192.168.1.110:3000",
        text: Binding(
          get: { solver.backendURLString },
          set: { solver.updateBackendURL($0) }
        )
      )
      .textInputAutocapitalization(.never)
      .autocorrectionDisabled()
      .keyboardType(.URL)

      Text("Run `npm run dev` on your Mac. Use the Network URL shown by Next.js, not localhost.")
        .font(.caption)
        .foregroundStyle(.secondary)
    }
  }

  private var sessionSection: some View {
    Section("Glasses capture") {
      HStack {
        statusPill(solver.phase.label, color: phaseColor)
        Spacer()
        statusPill(solver.isStreaming ? "Camera ready" : "Camera waiting", color: solver.isStreaming ? .green : .orange)
      }

      HStack {
        SwiftUI.Button {
          Task { await solver.startSolverSession() }
        } label: {
          Label("Start glasses", systemImage: "eyeglasses")
        }
        .buttonStyle(.borderedProminent)

        SwiftUI.Button {
          Task {
            if !solver.isStreaming {
              await solver.startSolverSession()
            }
            isFramingPreviewPresented = true
          }
        } label: {
          Label("Frame", systemImage: "viewfinder")
        }
        .buttonStyle(.bordered)
        .disabled(solver.phase == .connecting || solver.phase == .capturing || solver.phase == .uploading)
      }

      SwiftUI.Button {
        Task { await solver.captureFromGlasses() }
      } label: {
        Label(solver.hasResult ? "Quick retake" : "Quick capture", systemImage: "camera")
      }
      .buttonStyle(.bordered)
      .disabled(solver.phase == .connecting || solver.phase == .capturing || solver.phase == .uploading)

      if solver.isCapturingPhoto {
        Label("Capturing photo from glasses...", systemImage: "camera.viewfinder")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }

      if solver.isSending {
        Label("Updating glasses display...", systemImage: "rectangle.on.rectangle")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
    }
  }

  @ViewBuilder
  private var previewSection: some View {
    if let image = solver.lastCapturedImage ?? solver.currentVideoFrame {
      Section(solver.lastCapturedImage == nil ? "Live frame" : "Last capture") {
        Image(uiImage: image)
          .resizable()
          .scaledToFit()
          .clipShape(RoundedRectangle(cornerRadius: 10))
          .overlay {
            RoundedRectangle(cornerRadius: 10)
              .stroke(.quaternary)
          }
      }
    }
  }

  private var resultSection: some View {
    Section("Result") {
      if let response = solver.latestResponse {
        if let question = response.question, !question.text.isEmpty {
          VStack(alignment: .leading, spacing: 6) {
            Text("Question")
              .font(.caption.weight(.semibold))
              .foregroundStyle(.secondary)
            Text(question.text)
              .font(.body)
            Text("\(question.subject) - \(question.problemType) - \(Int(question.confidence * 100))%")
              .font(.caption)
              .foregroundStyle(.secondary)
          }
          .padding(.vertical, 4)
        }

        ForEach(Array(response.displayCards.enumerated()), id: \.element.id) { index, card in
          Button {
            Task { await solver.showCard(at: index) }
          } label: {
            VStack(alignment: .leading, spacing: 6) {
              Text(card.title)
                .font(.headline)
                .foregroundStyle(.primary)
              Text(card.body)
                .font(.body)
                .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
          }
          .buttonStyle(.plain)
        }

        HStack {
          SwiftUI.Button("Previous") {
            Task { await solver.showPreviousCard() }
          }
          .buttonStyle(.bordered)
          .disabled(solver.displayCards.count < 2)

          SwiftUI.Button("Next") {
            Task { await solver.showNextCard() }
          }
          .buttonStyle(.bordered)
          .disabled(solver.displayCards.count < 2)

          SwiftUI.Button("Retake") {
            Task { await solver.retake() }
          }
          .buttonStyle(.borderedProminent)
        }
      } else {
        Text("No question solved yet. Start the glasses session, frame the question, then capture.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
      }
    }
  }

  private var phaseColor: Color {
    switch solver.phase {
    case .solved:
      return .green
    case .error, .blocked:
      return .red
    case .recaptureNeeded, .capturing, .uploading, .connecting:
      return .orange
    case .idle, .framing:
      return .blue
    }
  }

  private func statusPill(_ text: String, color: Color) -> some View {
    Text(text)
      .font(.caption.weight(.semibold))
      .foregroundStyle(color)
      .padding(.horizontal, 10)
      .padding(.vertical, 6)
      .background(color.opacity(0.12), in: Capsule())
  }
}

private struct FramingPreviewView: View {
  @Bindable var solver: SolverViewModel
  @Environment(\.dismiss) private var dismiss

  private let zoomLevels: [Double] = [1, 2, 3]

  var body: some View {
    ZStack {
      Color.black.ignoresSafeArea()

      VStack(spacing: 0) {
        topBar
        livePreview
        controls
      }

      if solver.isCapturingPhoto {
        VStack(spacing: 12) {
          ProgressView()
            .tint(.white)
          Text("Capturing")
            .font(.headline)
            .foregroundStyle(.white)
        }
        .padding(24)
        .background(.black.opacity(0.72), in: RoundedRectangle(cornerRadius: 16))
      }
    }
    .task {
      if !solver.isStreaming {
        await solver.startSolverSession()
      }
    }
  }

  private var topBar: some View {
    HStack {
      Button {
        dismiss()
      } label: {
        Image(systemName: "xmark")
          .font(.headline)
          .frame(width: 42, height: 42)
          .background(.white.opacity(0.16), in: Circle())
      }
      .buttonStyle(.plain)
      .foregroundStyle(.white)

      Spacer()

      Text(solver.isStreaming ? "Camera ready" : "Starting camera")
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.white)

      Spacer()

      Color.clear
        .frame(width: 42, height: 42)
    }
    .padding(.horizontal, 18)
    .padding(.top, 14)
    .padding(.bottom, 10)
  }

  private var livePreview: some View {
    GeometryReader { proxy in
      ZStack {
        if let image = solver.currentVideoFrame {
          Image(uiImage: image)
            .resizable()
            .scaledToFit()
            .scaleEffect(solver.previewZoom)
            .frame(width: proxy.size.width, height: proxy.size.height)
            .clipped()
        } else {
          VStack(spacing: 12) {
            ProgressView()
              .tint(.white)
            Text("Waiting for glasses frame")
              .font(.subheadline)
              .foregroundStyle(.white.opacity(0.72))
          }
        }

        ViewfinderOverlay()
      }
      .frame(width: proxy.size.width, height: proxy.size.height)
      .clipped()
    }
  }

  private var controls: some View {
    VStack(spacing: 18) {
      HStack(spacing: 10) {
        ForEach(zoomLevels, id: \.self) { zoom in
          Button {
            solver.setPreviewZoom(zoom)
          } label: {
            Text("\(Int(zoom))x")
              .font(.headline.weight(.semibold))
              .foregroundStyle(solver.previewZoom == zoom ? .black : .white)
              .frame(width: 58, height: 38)
              .background(solver.previewZoom == zoom ? .white : .white.opacity(0.16), in: Capsule())
          }
          .buttonStyle(.plain)
        }
      }

      Button {
        Task {
          await solver.captureFromGlasses()
          dismiss()
        }
      } label: {
        ZStack {
          Circle()
            .fill(.white)
            .frame(width: 74, height: 74)
          Circle()
            .stroke(.black.opacity(0.82), lineWidth: 3)
            .frame(width: 62, height: 62)
        }
      }
      .buttonStyle(.plain)
      .disabled(!solver.isStreaming || solver.isCapturingPhoto || solver.phase == .uploading)
      .opacity((solver.isStreaming && !solver.isCapturingPhoto && solver.phase != .uploading) ? 1 : 0.44)
    }
    .padding(.top, 16)
    .padding(.bottom, 34)
    .frame(maxWidth: .infinity)
    .background(.black)
  }
}

private struct ViewfinderOverlay: View {
  var body: some View {
    RoundedRectangle(cornerRadius: 18)
      .stroke(.white.opacity(0.46), lineWidth: 1.5)
      .padding(22)
      .overlay {
        Crosshair()
          .stroke(.white.opacity(0.24), lineWidth: 1)
          .padding(22)
      }
  }
}

private struct Crosshair: Shape {
  func path(in rect: CGRect) -> Path {
    var path = Path()
    path.move(to: CGPoint(x: rect.midX, y: rect.minY))
    path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
    path.move(to: CGPoint(x: rect.minX, y: rect.midY))
    path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
    return path
  }
}
