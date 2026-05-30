# InboxLens DAT iOS App

InboxLens is a native iOS companion app for Meta Ray-Ban Display glasses, built from the Meta Wearables Device Access Toolkit `DisplayAccess` sample structure.

The app keeps the sample's DAT registration, settings, update, device-selection, display-session, and pending-send patterns. The original car-maintenance sample has been replaced with a glasses-first email decision flow.

## Features

- Register and connect Meta display glasses through DAT
- Send unread email triage cards to the glasses
- Show concise summaries, asks, deadlines, urgency, and suggested actions
- Draft preview-only replies with safety warnings
- Save drafts without sending
- Show follow-ups and later/ignore decisions
- Run entirely with mock email data while Gmail/backend wiring is developed

## Project

Open:

```text
ios/InboxLensDAT/InboxLens.xcodeproj
```

Scheme:

```text
InboxLens
```

## Running

1. Open `InboxLens.xcodeproj` in Xcode.
2. Set your signing team and bundle identifier.
3. Turn on Developer Mode in the Meta AI app.
4. Run the app on a physical iPhone.
5. Open Settings, register/connect the glasses, then return to Inbox.
6. Tap the glasses button or "Send to Glasses" on an email card.

## DAT Notes

The app uses:

- `MWDATCore` for registration, device state, and sessions
- `MWDATDisplay` for glasses display views
- `AutoDeviceSelector` filtered to devices that support display
- The sample's pending-action flow so tapping send can start the display session first

`Info.plist` is configured with the `inboxlens://` callback URL scheme and DAT keys inherited from the sample.
