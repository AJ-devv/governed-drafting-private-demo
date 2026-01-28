// src/gpt/gptClient.js
//
// Frontend client that calls the Edge GPT relay.
// No OpenAI key in browser.

import { ENV } from "../env";

// Prefer real Vite envs, fallback to env.js (StackBlitz-safe)
const EDGE_URL =
  import.meta.env?.VITE_EDGE_GPT_URL ||
  ENV?.EDGE_GPT_URL ||
  null;

const SUPABASE_ANON =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  ENV?.SUPABASE_ANON_KEY ||
  null;

console.log("🔌 Edge GPT URL resolved to:", EDGE_URL);

if (!EDGE_URL) {
  console.error(
    "❌ EDGE GPT URL is missing.\n" +
      "Set it in src/env.js as EDGE_GPT_URL.\n" +
      "Example:\n" +
      'EDGE_GPT_URL: "https://<project>.functions.supabase.co/gpt-relay"'
  );
}

export async function runGPT({
  mode,                 // "discuss" | "draft" | "edit"
  sanitizedDocument,     // tokenized only
  selectedText,          // tokenized only or null
  tokenMap,
  instructions,          // tokenized only (or will be rejected)
  sanitizationLocked = true,
}) {
  if (!EDGE_URL) throw new Error("EDGE_GPT_URL is not configured");

  // Send token metadata only (never originals)
  const tokenSummary = Object.entries(tokenMap || {}).map(([token, info]) => ({
    token,
    type: info?.type || "OTHER",
    // IMPORTANT: no original values ever
  }));

  const payload = {
    mode,
    instructions,
    sanitizedDocument,
    selectedText: selectedText ?? null,
    tokenSummary,
    governance: {
      sanitizationLocked: sanitizationLocked === true,
      workspace: "drafting",
    },
  };

  const headers = { "Content-Type": "application/json" };

  // Safe optional headers; harmless if JWT off, can help if mistakenly on
  if (SUPABASE_ANON) {
    headers["apikey"] = SUPABASE_ANON;
    headers["Authorization"] = `Bearer ${SUPABASE_ANON}`;
  }

  const res = await fetch(EDGE_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    // keep data empty
  }

  if (!res.ok) {
    throw new Error(data?.error || "Edge GPT request failed");
  }

  // Expected:
  // { type: "analysis"|"draft"|"edit"|"token_proposal", ... }
  return data;
}
