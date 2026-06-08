/*
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 * All rights reserved.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import MWDATCore
import SwiftUI

private enum AppTab: Hashable {
  case solver
  case settings
}

@main
struct InboxLensApp: App {
  @State private var wearablesViewModel: WearablesViewModel
  @State private var solverViewModel: SolverViewModel
  @State private var selectedTab: AppTab = .solver

  init() {
    do {
      try Wearables.configure()
    } catch {
      #if DEBUG
      NSLog("[QuestionSolver] Failed to configure Wearables SDK: \(error)")
      #endif
    }

    let wearables = Wearables.shared
    self._wearablesViewModel = State(wrappedValue: WearablesViewModel(wearables: wearables))
    self._solverViewModel = State(wrappedValue: SolverViewModel(wearables: wearables))
  }

  var body: some Scene {
    WindowGroup {
      TabView(selection: $selectedTab) {
        NavigationStack {
          SolverView(solver: solverViewModel)
        }
        .tabItem {
          Label("Solver", systemImage: "sparkles")
        }
        .tag(AppTab.solver)

        NavigationStack {
          SettingsView(
            viewModel: SettingsViewModel(
              registrationState: wearablesViewModel.registrationState,
              deviceItemStates: wearablesViewModel.deviceItemStates,
              requiresFirmwareUpdate: wearablesViewModel.requiresFirmwareUpdate,
              requiresDATAppUpdate: solverViewModel.requiresDATAppUpdate,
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
      .onChange(of: solverViewModel.didFailToStartSession) { _, didFailToStartSession in
        if didFailToStartSession {
          selectedTab = .settings
          solverViewModel.clearSessionStartFailure()
        }
      }
      .alert("Glasses Error", isPresented: $wearablesViewModel.showError) {
        SwiftUI.Button("OK") { wearablesViewModel.dismissError() }
      } message: {
        Text(wearablesViewModel.errorMessage)
      }
      .alert("Solver Error", isPresented: solverErrorBinding) {
        SwiftUI.Button("OK") { solverViewModel.errorMessage = nil }
      } message: {
        Text(solverViewModel.errorMessage ?? "")
      }

      RegistrationView(viewModel: wearablesViewModel)
    }
  }

  private var solverErrorBinding: Binding<Bool> {
    Binding(
      get: { solverViewModel.errorMessage != nil },
      set: { isPresented in
        if !isPresented {
          solverViewModel.errorMessage = nil
        }
      }
    )
  }
}
