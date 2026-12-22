// Вхід через Google (OAuth 2.0 authorization code). Секрети — лише в env (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).
import { decodeJwt } from "jose";

export function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri(origin) {
  return `${process.env.APP_URL || origin}/api/auth/google/callback`.replace(/([^:])\/\/+/g, "$1/");
}

export function authUrl(origin, state) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

// Обмінює code на дані користувача: { sub, email, name } або кидає помилку.
export async function exchangeCode(origin, code) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id_token) throw new Error("google token: " + (data.error || res.status));
  // id_token отримано напряму від Google по TLS (server-to-server) — підпис додатково не перевіряємо (OIDC Core 3.1.3.7)
  const p = decodeJwt(data.id_token);
  if (p.aud !== process.env.GOOGLE_CLIENT_ID || !["https://accounts.google.com", "accounts.google.com"].includes(p.iss)) {
    throw new Error("google token: bad aud/iss");
  }
  if (!p.sub || !p.email || p.email_verified === false) throw new Error("google token: unverified email");
  return { sub: String(p.sub), email: String(p.email).toLowerCase(), name: String(p.name || "").trim() };
}
