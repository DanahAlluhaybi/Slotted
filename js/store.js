// ---------------------------------------------------------------------------
// Local persistence layer. Everything lives in the browser's localStorage —
// no backend, no accounts. Falls back to in-memory storage if localStorage
// is unavailable (private browsing, etc.) so the app never crashes.
// ---------------------------------------------------------------------------

import { uid } from "./utils.js";

const KEYS = {
  events: "workpulse.events",
  tasks: "workpulse.tasks",
  settings: "workpulse.settings",
  demo: "workpulse.isDemo",
};

const DEFAULT_SETTINGS = { workStart: 8 * 60, workEnd: 22 * 60 };

// In-memory fallback, used transparently if localStorage throws.
const memoryFallback = {};
let usingMemoryFallback = false;

function safeGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    usingMemoryFallback = true;
    return memoryFallback[key] ?? null;
  }
}

function safeSet(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch (e) {
    usingMemoryFallback = true;
    memoryFallback[key] = value;
  }
}

export function isUsingMemoryFallback() {
  return usingMemoryFallback;
}

function readJSON(key, fallback) {
  const raw = safeGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function writeJSON(key, value) {
  safeSet(key, JSON.stringify(value));
}

// ---------- Events ----------
export function getEvents() {
  return readJSON(KEYS.events, []);
}
export function saveEvents(events) {
  writeJSON(KEYS.events, events);
}
export function addEvent(event) {
  const events = getEvents();
  const withId = { id: uid("evt"), ...event };
  events.push(withId);
  saveEvents(events);
  return withId;
}
export function updateEvent(id, patch) {
  const events = getEvents().map((e) => (e.id === id ? { ...e, ...patch } : e));
  saveEvents(events);
}
export function removeEvent(id) {
  saveEvents(getEvents().filter((e) => e.id !== id));
}

// ---------- Tasks ----------
export function getTasks() {
  return readJSON(KEYS.tasks, []);
}
export function saveTasks(tasks) {
  writeJSON(KEYS.tasks, tasks);
}
export function addTask(task) {
  const tasks = getTasks();
  const withId = { id: uid("task"), scheduled: null, createdAt: Date.now(), ...task };
  tasks.push(withId);
  saveTasks(tasks);
  return withId;
}
export function updateTask(id, patch) {
  const tasks = getTasks().map((t) => (t.id === id ? { ...t, ...patch } : t));
  saveTasks(tasks);
}
export function removeTask(id) {
  saveTasks(getTasks().filter((t) => t.id !== id));
}

// ---------- Settings ----------
export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readJSON(KEYS.settings, {}) };
}
export function saveSettings(settings) {
  writeJSON(KEYS.settings, settings);
}

// ---------- Demo mode / reset ----------
export function isDemoActive() {
  return safeGet(KEYS.demo) === "1";
}
export function setDemoActive(active) {
  safeSet(KEYS.demo, active ? "1" : "0");
}

export function loadDemoData(demoEvents, demoTasks) {
  saveEvents(demoEvents.map((e) => ({ id: uid("evt"), ...e })));
  saveTasks(demoTasks.map((t) => ({ id: uid("task"), scheduled: null, createdAt: Date.now(), ...t })));
  saveSettings(DEFAULT_SETTINGS);
  setDemoActive(true);
}

export function clearAll() {
  saveEvents([]);
  saveTasks([]);
  saveSettings(DEFAULT_SETTINGS);
  setDemoActive(false);
}

export function hasAnyData() {
  return getEvents().length > 0 || getTasks().length > 0;
}
