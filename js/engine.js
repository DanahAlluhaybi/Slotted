// ---------------------------------------------------------------------------
// Slotted scheduling engine.
//
// This is plain deterministic logic — no AI, no guessing. Given a task and the
// user's existing weekly schedule, it computes real free time and ranks
// candidate slots by a transparent, explainable scoring function.
// ---------------------------------------------------------------------------

import { addDays, dateKey, daysUntil, dateOnly, durationLabel, rangeLabel, clamp } from "./utils.js";

const TIME_OF_DAY_RANGES = {
  morning: [6 * 60, 12 * 60],
  afternoon: [12 * 60, 17 * 60],
  evening: [17 * 60, 22 * 60],
};

/**
 * Events that land on a given calendar date: weekly-recurring events matched
 * by weekday (the default — `recurring !== false`), plus one-time events
 * matched by their exact `date`.
 */
function eventsForDate(events, date) {
  const weekday = date.getDay();
  const dKey = dateKey(date);
  return events
    .filter((e) => (e.recurring === false ? e.date === dKey : e.day === weekday))
    .map((e) => ({ start: e.start, end: e.end, label: e.title, source: "event", category: e.category }))
    .sort((a, b) => a.start - b.start);
}

/** Scheduled task blocks that land on a specific date, sorted by start. */
function scheduledBlocksForDate(tasks, dKey, excludeTaskId) {
  return tasks
    .filter((t) => t.scheduled && t.scheduled.dateKey === dKey && t.id !== excludeTaskId)
    .map((t) => ({ start: t.scheduled.start, end: t.scheduled.end, label: t.name, source: "task", taskId: t.id }));
}

/** Merge a list of {start,end,...} intervals that may overlap, sorted by start. */
function mergeIntervals(intervals) {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged = [];
  for (const iv of sorted) {
    const last = merged[merged.length - 1];
    if (last && iv.start <= last.end) {
      last.end = Math.max(last.end, iv.end);
      last.items.push(iv);
    } else {
      merged.push({ start: iv.start, end: iv.end, items: [iv] });
    }
  }
  return merged;
}

export function getBusyIntervals(date, events, tasks, excludeTaskId) {
  const dKey = dateKey(date);
  const raw = [...eventsForDate(events, date), ...scheduledBlocksForDate(tasks, dKey, excludeTaskId)];
  return mergeIntervals(raw);
}

/** Free gaps within working hours on `date`, given already-merged busy intervals. */
export function getFreeIntervals(date, workStart, workEnd, busyIntervals, now) {
  let cursor = workStart;
  const isToday = now && dateKey(date) === dateKey(now);
  if (isToday) {
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    // Round up to the next 15-minute mark so we never suggest "right now, this second".
    const rounded = Math.ceil(nowMinutes / 15) * 15;
    cursor = Math.max(cursor, rounded);
  }

  const free = [];
  for (const busy of busyIntervals) {
    if (busy.start > cursor) {
      free.push({ start: cursor, end: Math.min(busy.start, workEnd) });
    }
    cursor = Math.max(cursor, busy.end);
  }
  if (cursor < workEnd) {
    free.push({ start: cursor, end: workEnd });
  }
  return free.filter((g) => g.end - g.start > 0);
}

function generateCandidates(freeIntervals, durationMinutes) {
  const candidates = [];
  for (const gap of freeIntervals) {
    const gapLength = gap.end - gap.start;
    if (gapLength >= durationMinutes) {
      candidates.push({ start: gap.start, end: gap.start + durationMinutes, gapLength });
    }
  }
  return candidates;
}

function preferredTimeMatch(candidate, preferredTimeOfDay) {
  if (!preferredTimeOfDay || !TIME_OF_DAY_RANGES[preferredTimeOfDay]) return 0.6; // neutral, no preference stated
  const [lo, hi] = TIME_OF_DAY_RANGES[preferredTimeOfDay];
  if (candidate.start >= lo && candidate.end <= hi) return 1;
  const overlap = Math.min(candidate.end, hi) - Math.max(candidate.start, lo);
  if (overlap > 0) return 0.5;
  return 0.1;
}

const PRIORITY_WEIGHT = { high: 1, medium: 0.6, low: 0.3 };

function scoreCandidate(candidate, date, task, now, searchWindowDays, deadlineDate) {
  const dayIndex = daysUntil(date, now);

  let urgency = 0.35; // mild default preference for "sooner rather than later"
  if (deadlineDate) {
    const totalWindow = Math.max(1, daysUntil(deadlineDate, now));
    urgency = clamp(1 - dayIndex / totalWindow, 0, 1);
  }

  const priorityWeight = PRIORITY_WEIGHT[task.priority] ?? 0.6;
  const earliness = clamp(1 - dayIndex / Math.max(1, searchWindowDays), 0, 1);
  const timeMatch = preferredTimeMatch(candidate, task.preferredTimeOfDay);
  const bestFit = 1 - clamp((candidate.gapLength - task.durationMinutes) / (task.durationMinutes * 3), 0, 1);

  const score =
    urgency * 0.32 +
    priorityWeight * 0.24 +
    earliness * 0.18 +
    timeMatch * 0.16 +
    bestFit * 0.1;

  return { score, breakdown: { urgency, priorityWeight, earliness, timeMatch, bestFit } };
}

export function buildReasons(candidate, date, task, now, deadlineDate) {
  const reasons = [];
  reasons.push(`${durationLabel(task.durationMinutes)} uninterrupted block`);
  reasons.push("No conflicting commitments");

  if (deadlineDate) {
    const dLeft = daysUntil(deadlineDate, date);
    const deadlineText =
      dLeft <= 0 ? "due today" : dLeft === 1 ? "due tomorrow" : `deadline in ${dLeft} day${dLeft === 1 ? "" : "s"}`;
    const priorityLabel = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
    reasons.push(`${priorityLabel} priority · ${deadlineText}`);
  } else if (task.priority === "high") {
    reasons.push("High priority — tackled early");
  } else {
    reasons.push("No deadline pressure — fits early to keep your week flexible");
  }

  if (task.preferredTimeOfDay && TIME_OF_DAY_RANGES[task.preferredTimeOfDay]) {
    const [lo, hi] = TIME_OF_DAY_RANGES[task.preferredTimeOfDay];
    const fullyInside = candidate.start >= lo && candidate.end <= hi;
    const overlaps = Math.min(candidate.end, hi) - Math.max(candidate.start, lo) > 0;
    if (fullyInside) {
      reasons.push(`Within your preferred ${task.preferredTimeOfDay} hours`);
    } else if (overlaps) {
      reasons.push(`Partly within your preferred ${task.preferredTimeOfDay} hours`);
    } else {
      reasons.push(`Outside your preferred ${task.preferredTimeOfDay} hours — but the best block available`);
    }
  } else {
    reasons.push("Within your working hours");
  }
  return reasons;
}

/**
 * Find the best slot(s) for a task.
 * events: recurring weekly Event[]; tasks: all Task[] (for conflict + scheduled-block awareness)
 * settings: { workStart, workEnd } in minutes since midnight
 * now: Date
 */
export function findBestSlots(task, events, tasks, settings, now, maxSearchDays = 21) {
  const deadlineDate = task.deadline ? dateOnly(new Date(task.deadline)) : null;
  const windowEnd = deadlineDate || addDays(now, maxSearchDays);
  const totalDays = Math.max(1, daysUntil(windowEnd, now) + 1);
  const searchDays = Math.min(totalDays, maxSearchDays);

  const allCandidates = [];
  for (let d = 0; d < searchDays; d++) {
    const date = addDays(dateOnly(now), d);
    if (deadlineDate && date > deadlineDate) break;

    const busy = getBusyIntervals(date, events, tasks, task.id);
    const free = getFreeIntervals(date, settings.workStart, settings.workEnd, busy, d === 0 ? now : null);
    const candidates = generateCandidates(free, task.durationMinutes);

    for (const c of candidates) {
      const { score, breakdown } = scoreCandidate(c, date, task, now, searchDays, deadlineDate);
      allCandidates.push({ date, start: c.start, end: c.end, gapLength: c.gapLength, score, breakdown });
    }
  }

  if (allCandidates.length === 0) {
    return { best: null, alternatives: [], reason: "no-slot" };
  }

  allCandidates.sort((a, b) => b.score - a.score);
  const best = allCandidates[0];
  best.reasons = buildReasons(best, best.date, task, now, deadlineDate);
  best.label = `${rangeLabel(best.start, best.end)}`;

  const alternatives = [];
  const seenDays = new Set([dateKey(best.date)]);
  for (const c of allCandidates.slice(1)) {
    const k = dateKey(c.date);
    if (seenDays.has(k)) continue;
    seenDays.add(k);
    c.label = rangeLabel(c.start, c.end);
    alternatives.push(c);
    if (alternatives.length >= 6) break;
  }

  return { best, alternatives, reason: "ok" };
}

/** After events/tasks change, find scheduled tasks whose slot now collides with an event. */
export function findConflicts(tasks, events) {
  const conflicted = [];
  for (const task of tasks) {
    if (!task.scheduled) continue;
    const date = dateOnly(new Date(task.scheduled.dateKey));
    const dayEvents = eventsForDate(events, date);
    const overlaps = dayEvents.some(
      (ev) => task.scheduled.start < ev.end && task.scheduled.end > ev.start
    );
    if (overlaps) conflicted.push(task.id);
  }
  return conflicted;
}

export function isSlotFree(date, start, end, events, tasks, excludeTaskId) {
  const busy = getBusyIntervals(date, events, tasks, excludeTaskId);
  return !busy.some((b) => start < b.end && end > b.start);
}
