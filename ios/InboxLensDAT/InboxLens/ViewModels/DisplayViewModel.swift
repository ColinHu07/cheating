/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

//
// DisplayViewModel.swift
//
// Manages the DAT display session lifecycle and sends InboxLens display
// screens. This keeps the DisplayAccess sample's pending-action pattern so
// the first triage card is queued while a display session starts.
//

import MWDATCore
import MWDATDisplay
import Observation
import SwiftUI

@Observable
@MainActor
class DisplayViewModel {
  var isConnected: Bool = false
  var isSending: Bool = false
  var errorMessage: String?
  var requiresDATAppUpdate: Bool = false
  var didFailToStartSession: Bool = false

  @ObservationIgnored private let wearables: WearablesInterface
  @ObservationIgnored private let inboxStore: InboxLensStore
  @ObservationIgnored private var deviceSelector: AutoDeviceSelector
  @ObservationIgnored private var deviceSession: DeviceSession?
  @ObservationIgnored private var display: Display?
  @ObservationIgnored private var stateListenerToken: AnyListenerToken?
  @ObservationIgnored private var coreStateTask: Task<Void, Never>?
  @ObservationIgnored private var sessionErrorTask: Task<Void, Never>?
  @ObservationIgnored private var registrationTask: Task<Void, Never>?
  @ObservationIgnored private var displayStateTask: Task<Void, Never>?
  @ObservationIgnored private var displayStateContinuation: AsyncStream<DisplayState>.Continuation?
  @ObservationIgnored private var pendingAction: (() async -> Void)?

  init(wearables: WearablesInterface, inboxStore: InboxLensStore) {
    self.wearables = wearables
    self.inboxStore = inboxStore
    self.deviceSelector = AutoDeviceSelector(wearables: wearables, filter: { $0.supportsDisplay() })
    observeRegistration()
  }

  isolated deinit {
    stateListenerToken = nil
    coreStateTask?.cancel()
    sessionErrorTask?.cancel()
    registrationTask?.cancel()
    displayStateTask?.cancel()
  }

  // MARK: - InboxLens display actions

  func sendCurrentTriage() async {
    guard let email = inboxStore.selectedEmail else { return }
    await sendTriage(email)
  }

  func sendTriage(_ email: InboxEmail) async {
    await send(
      InboxLensDisplay.triageCard(
        email: email,
        onSummarize: { [weak self] in
          Task { @MainActor in
            await self?.sendSummary(email)
          }
        },
        onReply: { [weak self] in
          Task { @MainActor in
            await self?.sendDraft(for: email)
          }
        },
        onLater: { [weak self] in
          Task { @MainActor in
            guard let self else { return }
            self.inboxStore.markLater(email)
            await self.sendConfirmation(
              title: "Saved for later",
              message: "\(email.senderName)'s thread is in your later queue."
            )
          }
        },
        onIgnore: { [weak self] in
          Task { @MainActor in
            guard let self else { return }
            self.inboxStore.markIgnored(email)
            if let next = self.inboxStore.selectNext(after: email) {
              await self.sendTriage(next)
            } else {
              await self.sendConfirmation(
                title: "Inbox clear",
                message: "No more active triage cards."
              )
            }
          }
        },
        onNext: { [weak self] in
          Task { @MainActor in
            guard let self else { return }
            if let next = self.inboxStore.selectNext(after: email) {
              await self.sendTriage(next)
            }
          }
        }
      )
    )
  }

  func sendSummary(_ email: InboxEmail) async {
    await send(
      InboxLensDisplay.summaryCard(
        email: email,
        onBack: { [weak self] in
          Task { @MainActor in
            await self?.sendTriage(email)
          }
        },
        onReply: { [weak self] in
          Task { @MainActor in
            await self?.sendDraft(for: email)
          }
        }
      )
    )
  }

  func sendDraft(for email: InboxEmail) async {
    let draft = inboxStore.generateDraft(for: email)
    await sendDraftPreview(email: email, draft: draft)
  }

  func sendDraftPreview(email: InboxEmail, draft: DraftPreview) async {
    await send(
      InboxLensDisplay.draftPreview(
        email: email,
        draft: draft,
        onSave: { [weak self] in
          Task { @MainActor in
            guard let self else { return }
            self.inboxStore.saveDraft(draft, for: email)
            await self.sendConfirmation(
              title: "Draft saved",
              message: "A Gmail draft is ready for \(email.senderName). Nothing was sent."
            )
          }
        },
        onWarmer: { [weak self] in
          Task { @MainActor in
            guard let self else { return }
            let revised = self.inboxStore.refineDraft(draft, for: email, refinement: .warmer)
            await self.sendDraftPreview(email: email, draft: revised)
          }
        },
        onShorter: { [weak self] in
          Task { @MainActor in
            guard let self else { return }
            let revised = self.inboxStore.refineDraft(draft, for: email, refinement: .shorter)
            await self.sendDraftPreview(email: email, draft: revised)
          }
        },
        onBack: { [weak self] in
          Task { @MainActor in
            await self?.sendTriage(email)
          }
        }
      )
    )
  }

  func sendFollowUps() async {
    await send(
      InboxLensDisplay.followUps(
        items: inboxStore.followUps,
        onBack: { [weak self] in
          Task { @MainActor in
            await self?.sendCurrentTriage()
          }
        }
      )
    )
  }

  private func sendConfirmation(title: String, message: String) async {
    await send(
      InboxLensDisplay.confirmation(
        title: title,
        message: message,
        onBack: { [weak self] in
          Task { @MainActor in
            await self?.sendCurrentTriage()
          }
        }
      )
    )
  }

  // MARK: - Registration Observation

  private func observeRegistration() {
    registrationTask = Task { [weak self] in
      guard let wearables = self?.wearables else { return }
      for await state in wearables.registrationStateStream() {
        guard let self, !Task.isCancelled else { return }
        if state == .available || state == .unavailable {
          await self.resetDisplaySession()
        }
      }
    }
  }

  private func resetDisplaySession() async {
    await detachFromDisplay()
    deviceSelector = AutoDeviceSelector(wearables: wearables, filter: { $0.supportsDisplay() })
  }

  // MARK: - Public display API

  func send(_ view: some DisplayableView) async {
    if let display, isConnected {
      await doSend(view, on: display)
      return
    }

    let sendableView = view
    pendingAction = { [weak self] in
      guard let self, let cap = self.display else { return }
      await self.doSend(sendableView, on: cap)
    }

    if display == nil {
      await attachToDisplay()
    }
  }

  private func doSend(_ view: some DisplayableView, on capability: Display) async {
    isSending = true
    defer { isSending = false }

    do {
      try await capability.send(view)
    } catch {
      let message = (error as? DisplayError)?.description ?? error.localizedDescription
      errorMessage = message
    }
  }

  // MARK: - Session Management

  func attachToDisplay() async {
    guard display == nil else { return }

    didFailToStartSession = false

    do {
      let devSession = try wearables.createSession(deviceSelector: deviceSelector)
      deviceSession = devSession

      let stateStream = devSession.stateStream()
      let errorStream = devSession.errorStream()
      coreStateTask = Task { [weak self] in
        for await sessionState in stateStream {
          guard let self, !Task.isCancelled else { return }
          switch sessionState {
          case .started:
            self.requiresDATAppUpdate = false
            self.didFailToStartSession = false
            await self.setupDisplay(on: devSession)
          case .stopping, .stopped:
            self.isConnected = false
            self.display = nil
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
          self.handleSessionError(error)
        }
      }

      try devSession.start()
    } catch DeviceSessionError.datAppOnTheGlassesUpdateRequired {
      requiresDATAppUpdate = true
      didFailToStartSession = true
      errorMessage = DeviceSessionError.datAppOnTheGlassesUpdateRequired.localizedDescription
    } catch {
      requiresDATAppUpdate = false
      didFailToStartSession = true
      errorMessage = "Failed to create session: \(error.localizedDescription)"
    }
  }

  func clearSessionStartFailure() {
    didFailToStartSession = false
  }

  private func setupDisplay(on devSession: DeviceSession) async {
    guard display == nil else { return }

    do {
      let capability = try devSession.addDisplay()

      let (stateStream, continuation) = AsyncStream.makeStream(of: DisplayState.self)
      displayStateContinuation = continuation
      stateListenerToken = capability.statePublisher.listen { state in
        continuation.yield(state)
      }

      displayStateTask = Task { [weak self] in
        for await state in stateStream {
          guard let self, !Task.isCancelled else { return }
          switch state {
          case .starting:
            break
          case .started:
            self.isConnected = true
            if let action = self.pendingAction {
              self.pendingAction = nil
              await action()
            }
          case .stopping:
            self.isConnected = false
          case .stopped:
            self.isConnected = false
            self.stateListenerToken = nil
            self.displayStateContinuation?.finish()
            self.displayStateContinuation = nil
            self.display = nil
            self.coreStateTask?.cancel()
            self.coreStateTask = nil
            self.deviceSession?.stop()
            self.deviceSession = nil
          }
        }
      }

      await capability.start()
      display = capability
    } catch {
      errorMessage = "Failed to start display: \(error.localizedDescription)"
    }
  }

  func detachFromDisplay() async {
    stateListenerToken = nil
    displayStateContinuation?.finish()
    displayStateContinuation = nil
    displayStateTask?.cancel()
    displayStateTask = nil
    await display?.stop()
    display = nil
    coreStateTask?.cancel()
    coreStateTask = nil
    sessionErrorTask?.cancel()
    sessionErrorTask = nil
    deviceSession?.stop()
    deviceSession = nil
    isConnected = false
  }

  private func handleSessionError(_ error: DeviceSessionError) {
    requiresDATAppUpdate = error == .datAppOnTheGlassesUpdateRequired
    didFailToStartSession = true
    errorMessage = error.localizedDescription
  }
}
