import { google } from "googleapis";
import type { Credentials, OAuth2Client } from "google-auth-library";
import type { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { canStoreTokens, readTokens } from "@/lib/tokenStore";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.freebusy"
];

export const SESSION_COOKIE = "inboxlens_session";

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.NEXT_PUBLIC_APP_URL);
}

export function getOAuthClient(): OAuth2Client | null {
  if (!googleConfigured()) return null;

  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.NEXT_PUBLIC_APP_URL}/api/auth/google/callback`
  );
}

export function getAuthUrl(state: string) {
  const client = getOAuthClient();
  if (!client) throw new Error("Google OAuth is not configured.");

  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GOOGLE_SCOPES,
    state
  });
}

export async function getAuthorizedClient(cookies: ReadonlyRequestCookies) {
  const sessionId = cookies.get(SESSION_COOKIE)?.value;
  if (!sessionId || !googleConfigured() || !canStoreTokens()) return null;

  const tokens = readTokens(sessionId);
  if (!tokens) return null;

  const client = getOAuthClient();
  if (!client) return null;
  const credentials: Credentials = {
    access_token: tokens.access_token ?? undefined,
    refresh_token: tokens.refresh_token ?? undefined,
    scope: tokens.scope ?? undefined,
    token_type: tokens.token_type ?? undefined,
    expiry_date: tokens.expiry_date ?? undefined
  };
  client.setCredentials(credentials);
  return client;
}

export function newSessionId() {
  return crypto.randomUUID();
}
