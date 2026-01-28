// src/auth/AuthGate.jsx
import React, { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

/**
 * DEV BYPASS SWITCH
 * - true  => bypass Supabase magic-link auth (StackBlitz-friendly)
 * - false => use real Supabase auth flow (local dev / hosted preview)
 */
const DEV_BYPASS_AUTH = true;

// Stable deterministic dev identity (no DB access; UI-only)
const DEV_USER = {
  id: "dev-user-0001",
  email: "dev@local",
};

const DEV_TEAM_ID = "dev-team-0001";

export default function AuthGate({ children, onReady }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");

  // ---------- DEV BYPASS PATH ----------
  useEffect(() => {
    if (!DEV_BYPASS_AUTH) return;

    // Immediately “authenticate” in dev mode
    onReady?.({
      currentUser: DEV_USER,
      currentTeamId: DEV_TEAM_ID,
    });

    setLoading(false);
  }, [onReady]);

  // ---------- REAL AUTH PATH (kept for later) ----------
  useEffect(() => {
    if (DEV_BYPASS_AUTH) return;

    let mounted = true;

    async function init() {
      try {
        // Best effort; some environments won’t support it
        await supabase.auth.getSessionFromUrl();
      } catch {
        // ignore
      }

      const { data } = await supabase.auth.getSession();
      if (!mounted) return;

      setSession(data.session ?? null);
      setLoading(false);
    }

    init();

    const { data: sub } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession ?? null);
        setLoading(false);
      }
    );

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (DEV_BYPASS_AUTH) return;
    if (!session?.user) return;

    onReady?.({
      currentUser: session.user,
      currentTeamId: "TEMP_TEAM_ID", // replaced later by ensurePersonalTeam(user)
    });
  }, [session, onReady]);

  async function sendMagicLink(e) {
    e.preventDefault();
    setStatus("");

    if (!email) {
      setStatus("Enter your email.");
      return;
    }

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) setStatus(error.message);
    else setStatus("Check your email for the magic link.");
  }

  // ---------- RENDER ----------
  if (loading) {
    return <div style={{ padding: 16 }}>Loading…</div>;
  }

  // In dev bypass, we never show sign-in
  if (DEV_BYPASS_AUTH) {
    return <>{children}</>;
  }

  // Real auth UI (later)
  if (!session?.user) {
    return (
      <div style={{ padding: 16, maxWidth: 420 }}>
        <h2>Sign in</h2>
        <form onSubmit={sendMagicLink}>
          <input
            type="email"
            placeholder="you@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={{ width: "100%", padding: 8, marginBottom: 8 }}
          />
          <button type="submit">Send magic link</button>
        </form>
        {status && <div style={{ marginTop: 8 }}>{status}</div>}
      </div>
    );
  }

  return <>{children}</>;
}
