// ---------------------------------------------------------------------------
// Supabase client setup.
//
// The URL and publishable key below are meant to be public — they are safe
// to ship in client-side code. Every table is locked down with Row Level
// Security (see supabase_schema.sql at the project root), so this key alone
// can never read or write another user's data.
//
// The client library itself loads from a CDN <script> tag in index.html
// (window.supabase). If that fails to load — offline, a strict network
// filter, the CDN being unreachable — `supabase` below is simply `null` and
// every function in auth.js degrades gracefully to "signed out". The app's
// local/demo mode never depends on this file at all, so it keeps working
// either way.
// ---------------------------------------------------------------------------

const SUPABASE_URL = "https://hiwemstmparlfokqhkiu.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_c7f4K2vPKuDEtF8aDOOXVQ_IB3vLxl9";

export const supabase =
  typeof window !== "undefined" && window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
    : null;
