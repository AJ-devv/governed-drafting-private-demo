// src/auth/resolveIntentClient.js
//
// Thin client for resolve-intent edge function
// NO logic here. NO heuristics. NO fallbacks.

import { ENV } from "../env";

const RESOLVE_INTENT_URL =
  import.meta.env?.VITE_RESOLVE_INTENT_URL ||
  ENV?.RESOLVE_INTENT_URL ||
  null;

const SUPABASE_ANON =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  ENV?.SUPABASE_ANON_KEY ||
  null;

if (!RESOLVE_INTENT_URL) {
  console.warn(
    "⚠️ resolve-intent URL not configured. W2 will fall back to client logic."
  );
}

export async function resolveIntent(payload) {
  // HARD FAIL SILENTLY — do NOT break W2
  if (!RESOLVE_INTENT_URL) {
    return null;
  }

  try {
    const res = await fetch(RESOLVE_INTENT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(SUPABASE_ANON
          ? {
              apikey: SUPABASE_ANON,
              Authorization: `Bearer ${SUPABASE_ANON}`,
            }
          : {}),
      },
      body: JSON.stringify(payload),
    });

    // Edge may intentionally return empty or non-JSON
    const text = await res.text();
    if (!text || !text.trim()) return null;

    return JSON.parse(text);
  } catch (err) {
    console.warn("resolveIntent failed; falling back to client logic", err);
    return null;
  }
}
