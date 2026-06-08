# Solver DAT iOS App

Solver is a native iOS companion app for Meta Ray-Ban Display glasses, built from the Meta Wearables Device Access Toolkit sample structure.

The app keeps DAT registration, settings, update checks, device selection, display sessions, and now adds glasses camera capture for a study/accessibility question-solver flow.

## Features

- Register and connect Meta display glasses through DAT
- Start a glasses camera stream with `MWDATCamera`
- Capture a JPEG photo from the glasses
- Upload the image to the local Next backend at `/api/v1/solve-snapshot`
- Render Answer, Why, and Steps cards on the phone and glasses
- Ask for recapture when the image is blurry, too small, dark, or cut off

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

1. In the repo root, create `.env.local` with `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash`.
2. Start the backend with `npm run dev`.
3. Copy the Network URL printed by Next.js, for example `http://192.168.1.110:3000`.
4. Open the Xcode project.
5. Set your signing team and run on a physical iPhone.
6. In the Solver tab, paste the Network URL into Local backend.
7. Open Settings, register/connect the glasses, then return to Solver.
8. Tap Start glasses, frame a question, then capture.

## DAT Notes

The app uses:

- `MWDATCore` for registration, permissions, device state, and sessions
- `MWDATDisplay` for glasses display cards
- `MWDATCamera` for streaming and `capturePhoto(format: .jpeg)`
- `AutoDeviceSelector` filtered to devices that support display

`Info.plist` still uses the `inboxlens://` callback URL scheme inherited from the original scaffold. The visible app name is Solver.
