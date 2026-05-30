import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export interface StoredTokens {
  access_token?: string | null;
  refresh_token?: string | null;
  scope?: string | null;
  token_type?: string | null;
  expiry_date?: number | null;
}

interface TokenFile {
  sessions: Record<string, string>;
}

const tokenDir = path.join(process.cwd(), ".inboxlens");
const tokenPath = path.join(tokenDir, "tokens.json");

export function canStoreTokens() {
  return Boolean(getSecretSource());
}

export function saveTokens(sessionId: string, tokens: StoredTokens) {
  const file = readTokenFile();
  file.sessions[sessionId] = encrypt(JSON.stringify(tokens));
  writeTokenFile(file);
}

export function readTokens(sessionId: string): StoredTokens | null {
  const file = readTokenFile();
  const encrypted = file.sessions[sessionId];
  if (!encrypted) return null;
  return JSON.parse(decrypt(encrypted)) as StoredTokens;
}

export function deleteTokens(sessionId: string) {
  const file = readTokenFile();
  delete file.sessions[sessionId];
  writeTokenFile(file);
}

function readTokenFile(): TokenFile {
  if (!existsSync(tokenPath)) return { sessions: {} };
  return JSON.parse(readFileSync(tokenPath, "utf8")) as TokenFile;
}

function writeTokenFile(file: TokenFile) {
  if (!existsSync(tokenDir)) mkdirSync(tokenDir, { recursive: true });
  writeFileSync(tokenPath, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600 });
}

function getSecretSource() {
  return process.env.TOKEN_ENCRYPTION_KEY || process.env.AUTH_SECRET || process.env.GOOGLE_CLIENT_SECRET || "";
}

function encryptionKey() {
  const source = getSecretSource();
  if (!source) {
    throw new Error("Set TOKEN_ENCRYPTION_KEY or AUTH_SECRET before storing OAuth tokens.");
  }
  return crypto.createHash("sha256").update(source).digest();
}

function encrypt(plainText: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

function decrypt(payload: string) {
  const [ivRaw, tagRaw, encryptedRaw] = payload.split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivRaw, "base64url"));
  decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(encryptedRaw, "base64url")), decipher.final()]);
  return decrypted.toString("utf8");
}
