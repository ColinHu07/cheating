/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import MWDATCamera
import MWDATCore
import MWDATDisplay
import Observation
import SwiftUI

@Observable
@MainActor
final class SolverViewModel {
  var backendURLString: String
  var phase: SolverPhase = .idle
  var isConnected: Bool = false
  var isSending: Bool = false
  var isStreaming: Bool = false
  var isCapturingPhoto: Bool = false
  var requiresDATAppUpdate: Bool = false
  var didFailToStartSession: Bool = false
  var errorMessage: String?

  var currentVideoFrame: UIImage?
  var lastCapturedImage: UIImage?
  var previewZoom: Double = 1
  var latestResponse: SolveSnapshotResponse?
  var selectedCardIndex: Int = 0

  var displayCards: [SolverDisplayCard] {
    latestResponse?.displayCards ?? []
  }

  var currentCard: SolverDisplayCard? {
    guard displayCards.indices.contains(selectedCardIndex) else { return displayCards.first }
    return displayCards[selectedCardIndex]
  }

  var hasResult: Bool {
    !displayCards.isEmpty
  }

  @ObservationIgnored private let wearables: WearablesInterface
  @ObservationIgnored private var deviceSelector: AutoDeviceSelector
  @ObservationIgnored private var deviceSession: DeviceSession?
  @ObservationIgnored private var display: Display?
  @ObservationIgnored private var stream: MWDATCamera.Stream?

  @ObservationIgnored private var coreStateTask: Task<Void, Never>?
  @ObservationIgnored private var sessionErrorTask: Task<Void, Never>?
  @ObservationIgnored private var registrationTask: Task<Void, Never>?
  @ObservationIgnored private var displayStateTask: Task<Void, Never>?
  @ObservationIgnored private var displayStateContinuation: AsyncStream<DisplayState>.Continuation?
  @ObservationIgnored private var displayStateListenerToken: AnyListenerToken?
  @ObservationIgnored private var streamStateListenerToken: AnyListenerToken?
  @ObservationIgnored private var videoFrameListenerToken: AnyListenerToken?
  @ObservationIgnored private var photoDataListenerToken: AnyListenerToken?
  @ObservationIgnored private var streamErrorListenerToken: AnyListenerToken?
  @ObservationIgnored private var pendingDisplaySend: (() async -> Void)?
  @ObservationIgnored private var pendingCaptureZoom: Double = 1

  init(wearables: WearablesInterface) {
    self.wearables = wearables
    self.deviceSelector = AutoDeviceSelector(wearables: wearables, filter: { $0.supportsDisplay() })
    self.backendURLString = UserDefaults.standard.string(forKey: Self.backendURLDefaultsKey) ?? Self.defaultBackendURL
    observeRegistration()
  }

  isolated deinit {
    clearDisplayListeners()
    clearStreamListeners()
    coreStateTask?.cancel()
    sessionErrorTask?.cancel()
    registrationTask?.cancel()
    displayStateTask?.cancel()
    deviceSession?.stop()
  }

  func updateBackendURL(_ value: String) {
    backendURLString = value
    UserDefaults.standard.set(value, forKey: Self.backendURLDefaultsKey)
  }

  func setPreviewZoom(_ zoom: Double) {
    previewZoom = min(max(zoom, 1), 3)
  }

  func selectDisplayZoom(_ zoom: Double) async {
    setPreviewZoom(zoom)
    await sendFrameQuestionCard()
  }

  func startSolverSession() async {
    phase = .connecting
    errorMessage = nil
    didFailToStartSession = false

    guard await ensureCameraPermission() else {
      return
    }

    if let session = deviceSession, session.state == .started {
      await setupCapabilities(on: session)
      await sendFrameQuestionCard()
      return
    }

    do {
      let session = try wearables.createSession(deviceSelector: deviceSelector)
      deviceSession = session
      observeDeviceSession(session)
      try session.start()
    } catch DeviceSessionError.datAppOnTheGlassesUpdateRequired {
      requiresDATAppUpdate = true
      didFailToStartSession = true
      showError(DeviceSessionError.datAppOnTheGlassesUpdateRequired.localizedDescription)
    } catch {
      requiresDATAppUpdate = false
      didFailToStartSession = true
      showError("Failed to start glasses session: \(error.localizedDescription)")
    }
  }

  private func ensureCameraPermission() async -> Bool {
    do {
      let currentStatus = try await wearables.checkPermissionStatus(.camera)
      if currentStatus == .granted {
        return true
      }

      let requestedStatus = try await wearables.requestPermission(.camera)
      guard requestedStatus == .granted else {
        showError("Camera permission is \(String(describing: requestedStatus)). Open Meta AI and allow camera access for Solver, then try again.")
        return false
      }

      return true
    } catch {
      showError("Camera permission failed before the glasses session started. Open Meta AI, confirm Solver is registered, allow camera access, then try again. \(error)")
      return false
    }
  }

  func captureFromGlasses() async {
    errorMessage = nil

    if stream == nil || !isStreaming {
      await startSolverSession()
      guard stream != nil else { return }
    }

    phase = .capturing
    isCapturingPhoto = true
    pendingCaptureZoom = previewZoom
    await sendStatus(title: "Reading...", message: "Hold still while I capture the question.")

    let didStartPhotoCapture = stream?.capturePhoto(format: .jpeg) ?? false
    if !didStartPhotoCapture {
      isCapturingPhoto = false
      if let preview = currentVideoFrame?.solverCenterCropped(zoom: pendingCaptureZoom),
        let fallback = preview.jpegData(compressionQuality: 0.84)
      {
        await solveSnapshot(jpegData: fallback, preview: preview)
      } else {
        showError("No camera frame is ready yet. Move closer and try again.")
        await sendFrameQuestionCard()
      }
    }
  }

  func retake() async {
    latestResponse = nil
    selectedCardIndex = 0
    lastCapturedImage = nil
    await sendFrameQuestionCard()
  }

  func showPreviousCard() async {
    guard !displayCards.isEmpty else { return }
    selectedCardIndex = max(0, selectedCardIndex - 1)
    await sendCurrentSolutionCard()
  }

  func showNextCard() async {
    guard !displayCards.isEmpty else { return }
    selectedCardIndex = min(displayCards.count - 1, selectedCardIndex + 1)
    await sendCurrentSolutionCard()
  }

  func showCard(at index: Int) async {
    guard displayCards.indices.contains(index) else { return }
    selectedCardIndex = index
    await sendCurrentSolutionCard()
  }

  func clearSessionStartFailure() {
    didFailToStartSession = false
  }

  func detach() async {
    clearDisplayListeners()
    clearStreamListeners()
    displayStateTask?.cancel()
    displayStateTask = nil
    coreStateTask?.cancel()
    coreStateTask = nil
    sessionErrorTask?.cancel()
    sessionErrorTask = nil
    await stream?.stop()
    stream = nil
    await display?.stop()
    display = nil
    deviceSession?.stop()
    deviceSession = nil
    isConnected = false
    isStreaming = false
    currentVideoFrame = nil
    phase = .idle
  }

  private func observeRegistration() {
    registrationTask = Task { [weak self] in
      guard let wearables = self?.wearables else { return }
      for await state in wearables.registrationStateStream() {
        guard let self, !Task.isCancelled else { return }
        if state == .available || state == .unavailable {
          await self.detach()
          self.deviceSelector = AutoDeviceSelector(wearables: self.wearables, filter: { $0.supportsDisplay() })
        }
      }
    }
  }

  private func observeDeviceSession(_ session: DeviceSession) {
    coreStateTask?.cancel()
    sessionErrorTask?.cancel()

    let stateStream = session.stateStream()
    let errorStream = session.errorStream()

    coreStateTask = Task { [weak self] in
      for await sessionState in stateStream {
        guard let self, !Task.isCancelled else { return }
        switch sessionState {
        case .started:
          self.requiresDATAppUpdate = false
          self.didFailToStartSession = false
          await self.setupCapabilities(on: session)
          await self.sendFrameQuestionCard()
        case .stopping, .stopped:
          self.isConnected = false
          self.isStreaming = false
          self.display = nil
          self.stream = nil
        case .starting, .idle, .paused:
          break
        @unknown default:
          break
        }
      }
    }

    sessionErrorTask = Task { [weak self] in
      for await error in errorStream {
        guard let self, !Task.isCancelled else { return }
        self.requiresDATAppUpdate = error == .datAppOnTheGlassesUpdateRequired
        self.didFailToStartSession = true
        self.showError(error.localizedDescription)
      }
    }
  }

  private func setupCapabilities(on session: DeviceSession) async {
    if display == nil {
      await setupDisplay(on: session)
    }

    if stream == nil {
      await setupCameraStream(on: session)
    }
  }

  private func setupDisplay(on session: DeviceSession) async {
    do {
      let capability = try session.addDisplay()
      display = capability

      let (stateStream, continuation) = AsyncStream.makeStream(of: DisplayState.self)
      displayStateContinuation = continuation
      displayStateListenerToken = capability.statePublisher.listen { state in
        continuation.yield(state)
      }

      displayStateTask = Task { [weak self] in
        for await state in stateStream {
          guard let self, !Task.isCancelled else { return }
          switch state {
          case .started:
            self.isConnected = true
            if let pending = self.pendingDisplaySend {
              self.pendingDisplaySend = nil
              await pending()
            }
          case .stopping, .stopped:
            self.isConnected = false
          case .starting:
            break
          }
        }
      }

      await capability.start()
      if capability.state == .started {
        isConnected = true
        if let pending = pendingDisplaySend {
          pendingDisplaySend = nil
          await pending()
        }
      }
    } catch {
      showError("Failed to start display: \(error.localizedDescription)")
    }
  }

  private func setupCameraStream(on session: DeviceSession) async {
    let config = StreamConfiguration(
      videoCodec: VideoCodec.raw,
      resolution: StreamingResolution.low,
      frameRate: 24
    )

    do {
      guard let newStream = try session.addStream(config: config) else {
        showError("Could not create camera stream.")
        return
      }

      stream = newStream
      setupStreamListeners(for: newStream)
      await newStream.start()
    } catch {
      showError("Failed to start camera stream: \(error.localizedDescription)")
    }
  }

  private func setupStreamListeners(for stream: MWDATCamera.Stream) {
    streamStateListenerToken = stream.statePublisher.listen { [weak self] state in
      Task { @MainActor in self?.handleStreamState(state) }
    }

    videoFrameListenerToken = stream.videoFramePublisher.listen { [weak self] frame in
      Task { @MainActor in
        self?.currentVideoFrame = frame.makeUIImage()
      }
    }

    photoDataListenerToken = stream.photoDataPublisher.listen { [weak self] photoData in
      Task { @MainActor in
        await self?.handlePhotoData(photoData)
      }
    }

    streamErrorListenerToken = stream.errorPublisher.listen { [weak self] error in
      Task { @MainActor in
        self?.showError(error.localizedDescription)
      }
    }
  }

  private func handleStreamState(_ state: StreamState) {
    switch state {
    case .streaming:
      isStreaming = true
      if phase == .connecting || phase == .idle {
        phase = .framing
      }
    case .stopping, .stopped:
      isStreaming = false
    case .waitingForDevice, .starting, .paused:
      isStreaming = false
    }
  }

  private func handlePhotoData(_ photoData: PhotoData) async {
    isCapturingPhoto = false
    guard let image = UIImage(data: photoData.data) else {
      await solveSnapshot(jpegData: photoData.data, preview: nil)
      return
    }

    let preview = image.solverCenterCropped(zoom: pendingCaptureZoom)
    let jpegData = preview.jpegData(compressionQuality: 0.9) ?? photoData.data
    await solveSnapshot(jpegData: jpegData, preview: preview)
  }

  private func solveSnapshot(jpegData: Data, preview: UIImage?) async {
    guard let baseURL = normalizedBackendURL() else {
      showError(SolverAPIError.invalidBaseURL.localizedDescription)
      return
    }

    lastCapturedImage = preview
    phase = .uploading
    await sendStatus(title: "Solving...", message: "Gemini is reading the question.")

    do {
      let response = try await SolverAPIClient(baseURL: baseURL).solveSnapshot(jpegData: jpegData)
      latestResponse = response
      selectedCardIndex = 0

      switch response.status {
      case .solved:
        phase = .solved
      case .recaptureNeeded:
        phase = .recaptureNeeded
      case .blocked:
        phase = .blocked
      case .error:
        phase = .error
      }

      await sendCurrentSolutionCard()
    } catch {
      showError(error.localizedDescription)
      await sendStatus(title: "Could not solve", message: "Check backend, then center the full question and retake.")
    }
  }

  private func sendFrameQuestionCard() async {
    phase = .framing
    await send(
      SolverDisplay.frameQuestion(
        status: isStreaming ? "Camera is ready." : "Starting glasses camera...",
        zoom: previewZoom,
        onZoom1x: { [weak self] in
          Task { @MainActor in
            await self?.selectDisplayZoom(1)
          }
        },
        onZoom2x: { [weak self] in
          Task { @MainActor in
            await self?.selectDisplayZoom(2)
          }
        },
        onZoom3x: { [weak self] in
          Task { @MainActor in
            await self?.selectDisplayZoom(3)
          }
        },
        onCapture: { [weak self] in
          Task { @MainActor in
            await self?.captureFromGlasses()
          }
        }
      )
    )
  }

  private func sendStatus(title: String, message: String) async {
    await send(SolverDisplay.status(title: title, message: message))
  }

  private func sendCurrentSolutionCard() async {
    guard let card = currentCard else {
      await sendStatus(title: "Try again", message: "No display cards were returned.")
      return
    }

    await send(
      SolverDisplay.solutionCard(
        card: card,
        position: "\(selectedCardIndex + 1) / \(displayCards.count)",
        onPrevious: { [weak self] in
          Task { @MainActor in
            await self?.showPreviousCard()
          }
        },
        onNext: { [weak self] in
          Task { @MainActor in
            await self?.showNextCard()
          }
        },
        onRetake: { [weak self] in
          Task { @MainActor in
            await self?.retake()
          }
        }
      )
    )
  }

  private func send(_ view: some DisplayableView) async {
    guard let display, isConnected else {
      let sendableView = view
      pendingDisplaySend = { [weak self] in
        guard let self, let display = self.display else { return }
        await self.doSend(sendableView, on: display)
      }
      return
    }

    await doSend(view, on: display)
  }

  private func doSend(_ view: some DisplayableView, on display: Display) async {
    isSending = true
    defer { isSending = false }

    do {
      try await display.send(view)
    } catch {
      showError((error as? DisplayError)?.description ?? error.localizedDescription)
    }
  }

  private func clearDisplayListeners() {
    displayStateListenerToken = nil
    displayStateContinuation?.finish()
    displayStateContinuation = nil
  }

  private func clearStreamListeners() {
    streamStateListenerToken = nil
    videoFrameListenerToken = nil
    photoDataListenerToken = nil
    streamErrorListenerToken = nil
  }

  private func normalizedBackendURL() -> URL? {
    let trimmed = backendURLString.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }
    let withScheme = trimmed.contains("://") ? trimmed : "http://\(trimmed)"
    return URL(string: withScheme)
  }

  private func showError(_ message: String) {
    errorMessage = message
    phase = .error
  }

  private static let backendURLDefaultsKey = "solverBackendURL"
  private static let defaultBackendURL = "http://192.168.1.110:3000"
}

private extension UIImage {
  func solverCenterCropped(zoom: Double) -> UIImage {
    let clampedZoom = min(max(zoom, 1), 3)
    let normalized = solverNormalizedForCropping()
    guard clampedZoom > 1.01, let cgImage = normalized.cgImage else {
      return normalized
    }

    let width = CGFloat(cgImage.width)
    let height = CGFloat(cgImage.height)
    let cropWidth = width / CGFloat(clampedZoom)
    let cropHeight = height / CGFloat(clampedZoom)
    let cropRect = CGRect(
      x: (width - cropWidth) / 2,
      y: (height - cropHeight) / 2,
      width: cropWidth,
      height: cropHeight
    ).integral

    guard let cropped = cgImage.cropping(to: cropRect) else {
      return normalized
    }

    return UIImage(cgImage: cropped, scale: normalized.scale, orientation: .up)
  }

  private func solverNormalizedForCropping() -> UIImage {
    guard imageOrientation != .up else { return self }

    let renderer = UIGraphicsImageRenderer(size: size)
    return renderer.image { _ in
      draw(in: CGRect(origin: .zero, size: size))
    }
  }
}
