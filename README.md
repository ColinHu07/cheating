# InboxLens

InboxLens is a glasses-first email decision copilot. It is built as a real MVP scaffold with:

- V0 mock triage demo
- V1 Gmail unread triage and draft-only replies
- V2 voice dictation and AI reply refinement
- V3 Meta display-glasses web app route
- V4 calendar-aware replies, safety checks, and follow-up extraction

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

The app works in mock mode without credentials. Live Gmail/OpenAI/Calendar features activate when the environment variables in `.env.example` are configured.

## Native DAT iOS app

The Meta Wearables DAT iOS version lives in:

```text
ios/InboxLensDAT/InboxLens.xcodeproj
```

It is based on the upstream `DisplayAccess` sample app structure and replaces the original sample screens with InboxLens triage cards, summaries, draft previews, safety checks, and follow-ups for Meta Ray-Ban Display glasses.

## Google OAuth

Create an OAuth web client and add this redirect URI:

```text
http://localhost:3000/api/auth/google/callback
```

Requested scopes:

- `gmail.readonly` for unread message triage
- `gmail.compose` for creating drafts only
- `calendar.freebusy` for availability-aware replies

The app never calls Gmail send APIs. It creates drafts and requires preview/approval.

## Meta display-glasses route

The glasses-sized route is available at:

```text
http://localhost:3000/webapp
```

For hosted testing, deploy the app and set `META_WEBAPP_URL` to the deployed `/webapp` URL. The static metadata lives in `public/meta-webapp/manifest.json`.
