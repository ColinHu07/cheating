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

## Gemini Flash question solver

The repo also includes a Gemini Flash-only snapshot solver API for the glasses question-solver flow. It uses one Gemini call to read the image, extract the visible question, solve it, and return display-ready cards.

Configure:

```bash
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=gemini-3.5-flash
```

Call:

```bash
curl -X POST http://localhost:3000/api/v1/solve-snapshot \
  -F "image=@/path/to/question.jpg"
```

The response is normalized for the display:

```json
{
  "status": "solved",
  "request_id": "uuid",
  "display_cards": [
    { "type": "answer", "title": "Answer", "body": "x = 6" },
    { "type": "explanation", "title": "Why", "body": "Subtract 7, then divide by 2." },
    { "type": "steps", "title": "Steps", "body": "2x + 7 = 19\n2x = 12\nx = 6" }
  ]
}
```

This is intended for studying, tutoring, accessibility, and productivity. Do not use it in exams, interviews, or places where AI help or photography is prohibited.

## Native DAT iOS app

The Meta Wearables DAT iOS question-solver app lives in:

```text
ios/InboxLensDAT/InboxLens.xcodeproj
```

It is based on the upstream DAT sample structure and uses `MWDATDisplay` plus `MWDATCamera` to capture a glasses photo, call the local solver backend, and show compact answer cards on Meta Ray-Ban Display glasses.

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
