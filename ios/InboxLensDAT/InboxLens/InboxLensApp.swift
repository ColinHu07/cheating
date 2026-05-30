/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

//
// InboxLensApp.swift
//
// Native InboxLens companion app built on the DisplayAccess DAT sample
// structure. It keeps DAT registration/session handling and replaces the
// sample content with glasses-first email triage, summaries, and draft flows.
//

import MWDATCore
import SwiftUI

private enum AppTab: Hashable {
  case inbox
  case settings
}

@main
struct InboxLensApp: App {
  @State private var inboxStore: InboxLensStore
  @State private var wearablesViewModel: WearablesViewModel
  @State private var displayViewModel: DisplayViewModel
  @State private var selectedTab: AppTab = .inbox

  init() {
    do {
      try Wearables.configure()
    } catch {
      #if DEBUG
      NSLog("[InboxLens] Failed to configure Wearables SDK: \(error)")
      #endif
    }

    let wearables = Wearables.shared
    let inboxStore = InboxLensStore()
    self._inboxStore = State(wrappedValue: inboxStore)
    self._wearablesViewModel = State(wrappedValue: WearablesViewModel(wearables: wearables))
    self._displayViewModel = State(
      wrappedValue: DisplayViewModel(
        wearables: wearables,
        inboxStore: inboxStore
      )
    )
  }

  var body: some Scene {
    WindowGroup {
      TabView(selection: $selectedTab) {
        NavigationStack {
          InboxView(
            store: inboxStore,
            displayViewModel: displayViewModel
          )
        }
        .tabItem {
          Label("Inbox", systemImage: "tray.full")
        }
        .tag(AppTab.inbox)

        NavigationStack {
          SettingsView(
            viewModel: SettingsViewModel(
              registrationState: wearablesViewModel.registrationState,
              deviceItemStates: wearablesViewModel.deviceItemStates,
              requiresFirmwareUpdate: wearablesViewModel.requiresFirmwareUpdate,
              requiresDATAppUpdate: displayViewModel.requiresDATAppUpdate,
              connectGlasses: {
                Task {
                  await wearablesViewModel.connectGlasses()
                }
              },
              disconnectGlasses: {
                Task {
                  await wearablesViewModel.disconnectGlasses()
                }
              },
              openFirmwareUpdate: {
                wearablesViewModel.openFirmwareUpdate()
              },
              openDATGlassesAppUpdate: {
                wearablesViewModel.openDATGlassesAppUpdate()
              }
            )
          )
        }
        .tabItem {
          Label("Settings", systemImage: "gearshape")
        }
        .tag(AppTab.settings)
      }
      .onChange(of: displayViewModel.didFailToStartSession) { _, didFailToStartSession in
        if didFailToStartSession {
          selectedTab = .settings
          displayViewModel.clearSessionStartFailure()
        }
      }
      .alert("Glasses Error", isPresented: $wearablesViewModel.showError) {
        SwiftUI.Button("OK") { wearablesViewModel.dismissError() }
      } message: {
        Text(wearablesViewModel.errorMessage)
      }

      RegistrationView(viewModel: wearablesViewModel)
    }
  }
}
