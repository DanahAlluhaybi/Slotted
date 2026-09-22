// ---------------------------------------------------------------------------
// Supabase-backed persistence — mirrors store.js's function surface, but
// async and scoped to the signed-in user via Row Level Security (see
// supabase_schema.sql). Used only once a session exists; see dataLayer.js.
// ---------------------------------------------------------------------------

import { supabase } from "./supabaseClient.js";

let currentUserId = null;
export function setUserId(id) {
  currentUserId = id;
}

function requireUser() {
  if (!currentUserId) throw new Error("cloudStore used before sign-in");
  return currentUserId;
}

const DEFAULT_SETTINGS = { workStart: 8 * 60, workEnd: 22 * 60 };

// ---------- Events ----------
export async function getEvents() {
  const { data, error } = await supabase.from("events").select("*").order("day").order("start");
  if (error) throw error;
  return data.map(rowToEvent);
}
export async function saveEvents() {
  throw new Error("saveEvents() isn't supported while signed in — use addEvent/updateEvent/removeEvent.");
}
export async function addEvent(event) {
  const row = {
    user_id: requireUser(),
    title: event.title,
    day: event.day,
    start: event.start,
    end: event.end,
    category: event.category,
    recurring: event.recurring !== false,
    date: event.date || null,
  };
  const { data, error } = await supabase.from("events").insert(row).select().single();
  if (error) throw error;
  return rowToEvent(data);
}
export async function updateEvent(id, patch) {
  const row = {};
  if ("title" in patch) row.title = patch.title;
  if ("day" in patch) row.day = patch.day;
  if ("start" in patch) row.start = patch.start;
  if ("end" in patch) row.end = patch.end;
  if ("category" in patch) row.category = patch.category;
  if ("recurring" in patch) row.recurring = patch.recurring !== false;
  if ("date" in patch) row.date = patch.date || null;
  const { error } = await supabase.from("events").update(row).eq("id", id);
  if (error) throw error;
}
export async function removeEvent(id) {
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) throw error;
}
function rowToEvent(row) {
  return {
    id: row.id,
    title: row.title,
    day: row.day,
    start: row.start,
    end: row.end,
    category: row.category,
    recurring: row.recurring !== false,
    date: row.date,
  };
}

// ---------- Tasks ----------
export async function getTasks() {
  const { data, error } = await supabase.from("tasks").select("*").order("created_at");
  if (error) throw error;
  return data.map(rowToTask);
}
export async function saveTasks() {
  throw new Error("saveTasks() isn't supported while signed in — use addTask/updateTask/removeTask.");
}
export async function addTask(task) {
  const row = {
    user_id: requireUser(),
    name: task.name,
    duration_minutes: task.durationMinutes,
    priority: task.priority,
    deadline: task.deadline || null,
    preferred_time_of_day: task.preferredTimeOfDay || null,
    scheduled: task.scheduled ?? null,
    recurring: !!task.recurring,
    recur_day: task.recurDay ?? null,
  };
  const { data, error } = await supabase.from("tasks").insert(row).select().single();
  if (error) throw error;
  return rowToTask(data);
}
export async function updateTask(id, patch) {
  const row = {};
  if ("name" in patch) row.name = patch.name;
  if ("durationMinutes" in patch) row.duration_minutes = patch.durationMinutes;
  if ("priority" in patch) row.priority = patch.priority;
  if ("deadline" in patch) row.deadline = patch.deadline || null;
  if ("preferredTimeOfDay" in patch) row.preferred_time_of_day = patch.preferredTimeOfDay || null;
  if ("scheduled" in patch) row.scheduled = patch.scheduled;
  if ("recurring" in patch) row.recurring = !!patch.recurring;
  if ("recurDay" in patch) row.recur_day = patch.recurDay ?? null;
  const { error } = await supabase.from("tasks").update(row).eq("id", id);
  if (error) throw error;
}
export async function removeTask(id) {
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) throw error;
}
function rowToTask(row) {
  return {
    id: row.id,
    name: row.name,
    durationMinutes: row.duration_minutes,
    priority: row.priority,
    deadline: row.deadline,
    preferredTimeOfDay: row.preferred_time_of_day,
    scheduled: row.scheduled,
    recurring: !!row.recurring,
    recurDay: row.recur_day,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  };
}

// ---------- Settings ----------
export async function getSettings() {
  const { data, error } = await supabase.from("settings").select("*").eq("user_id", requireUser()).maybeSingle();
  if (error) throw error;
  if (!data) return { ...DEFAULT_SETTINGS };
  return { workStart: data.work_start, workEnd: data.work_end };
}
export async function saveSettings(settings) {
  const row = { user_id: requireUser(), work_start: settings.workStart, work_end: settings.workEnd };
  const { error } = await supabase.from("settings").upsert(row);
  if (error) throw error;
}

// ---------- Demo mode / reset ----------
// "Try demo" is a local-only, zero-account feature (see store.js) and never
// touches a signed-in user's cloud data.
export async function isDemoActive() {
  return false;
}
export async function setDemoActive() {}
export async function loadDemoData() {
  throw new Error("Try Demo isn't available while signed in — sign out to use it.");
}

export async function clearAll() {
  const uid = requireUser();
  const [ev, tk] = await Promise.all([
    supabase.from("events").delete().eq("user_id", uid),
    supabase.from("tasks").delete().eq("user_id", uid),
  ]);
  if (ev.error) throw ev.error;
  if (tk.error) throw tk.error;
  await saveSettings(DEFAULT_SETTINGS);
}

export async function hasAnyData() {
  const [events, tasks] = await Promise.all([getEvents(), getTasks()]);
  return events.length > 0 || tasks.length > 0;
}
