// ---------------------------------------------------------------------------
// Facade over the two storage backends:
//   - store.js       localStorage, synchronous, no account needed (guest + Try Demo)
//   - cloudStore.js   Supabase, async, scoped to the signed-in user
//
// Every function here always returns a Promise, so app.js can `await` it
// regardless of which backend is active. The local backend is the default,
// so a page load with no session behaves exactly as before this file
// existed.
// ---------------------------------------------------------------------------

import * as Local from "./store.js";
import * as Cloud from "./cloudStore.js";

let backend = Local;

export function useLocalBackend() {
  backend = Local;
}
export function useCloudBackend(userId) {
  Cloud.setUserId(userId);
  backend = Cloud;
}
export function isCloud() {
  return backend === Cloud;
}

export async function getEvents() {
  return backend.getEvents();
}
export async function saveEvents(events) {
  return backend.saveEvents(events);
}
export async function addEvent(event) {
  return backend.addEvent(event);
}
export async function updateEvent(id, patch) {
  return backend.updateEvent(id, patch);
}
export async function removeEvent(id) {
  return backend.removeEvent(id);
}

export async function getTasks() {
  return backend.getTasks();
}
export async function saveTasks(tasks) {
  return backend.saveTasks(tasks);
}
export async function addTask(task) {
  return backend.addTask(task);
}
export async function updateTask(id, patch) {
  return backend.updateTask(id, patch);
}
export async function removeTask(id) {
  return backend.removeTask(id);
}

export async function getSettings() {
  return backend.getSettings();
}
export async function saveSettings(settings) {
  return backend.saveSettings(settings);
}

export async function isDemoActive() {
  return backend.isDemoActive();
}
export async function setDemoActive(active) {
  return backend.setDemoActive(active);
}
export async function loadDemoData(demoEvents, demoTasks) {
  return backend.loadDemoData(demoEvents, demoTasks);
}
export async function clearAll() {
  return backend.clearAll();
}
export async function hasAnyData() {
  return backend.hasAnyData();
}
