// ---------------------------------------------------------------------------
// Thin wrapper around Supabase Auth. Every function degrades gracefully to
// "signed out" / a friendly error if the Supabase client couldn't be created
// (see supabaseClient.js) — sign-in is an optional layer on top of the local
// app, never a requirement for it to run.
// ---------------------------------------------------------------------------

import { supabase } from "./supabaseClient.js";

const UNAVAILABLE_MSG = "Can't reach the sign-in service right now. Check your connection and try again.";

export async function signUp(email, password, fullName) {
  if (!supabase) throw new Error(UNAVAILABLE_MSG);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email, password) {
  if (!supabase) throw new Error(UNAVAILABLE_MSG);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// Sends a "reset your password" email with a link back to reset-password.html.
export async function resetPasswordForEmail(email) {
  if (!supabase) throw new Error(UNAVAILABLE_MSG);
  const base = window.location.href.replace(/forgot-password\.html.*$/, "");
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${base}reset-password.html`,
  });
  if (error) throw error;
}

// Sets a new password for whoever the current session belongs to — used on
// reset-password.html, after Supabase has turned the emailed link into a
// short-lived "recovery" session.
export async function updatePassword(newPassword) {
  if (!supabase) throw new Error(UNAVAILABLE_MSG);
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

// Fires `callback(session)` once with the current session shortly after
// subscribing, then again on every sign-in/sign-out. If Supabase isn't
// available, calls back once with `null` (treated as signed-out/local mode).
export function onAuthChange(callback) {
  if (!supabase) {
    queueMicrotask(() => callback(null));
    return { data: { subscription: { unsubscribe() {} } } };
  }
  return supabase.auth.onAuthStateChange((_event, session) => callback(session));
}

// First name (or the part of the email before @) for the signed-in user.
export function displayName(session) {
  if (!session) return "";
  const meta = session.user.user_metadata || {};
  if (meta.full_name) return String(meta.full_name).trim().split(/\s+/)[0];
  return session.user.email.split("@")[0];
}
