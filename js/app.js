import * as U from "./utils.js";
import * as Store from "./dataLayer.js";
import * as Auth from "./auth.js";
import * as Engine from "./engine.js";
import { generateDemoData } from "./demoData.js";

const now = new Date();

let events = [];
let tasks = [];
let settings = { workStart: 8 * 60, workEnd: 22 * 60 };
let currentRecommendation = null; // { task, best, alternatives, selected }
let visibleAltCount = 2;
let currentSession = null; // Supabase session, or null when signed out / local mode

// ---------- DOM refs ----------
const $ = (id) => document.getElementById(id);
const mainGrid = $("main-grid");
const emptyState = $("empty-state");
const conflictBanner = $("conflict-banner");
const recBlock = $("rec-block");
const taskListEl = $("task-list");
const calGrid = $("cal-grid");
const daybarWrap = $("daybar-wrap");
const daybarEl = $("daybar");
const daybarLabels = $("daybar-labels");

// ---------- init ----------
function init() {
  wireStaticEvents();
  wireAuth();
  // Keep the "now" line on the calendar accurate if the tab is left open.
  setInterval(() => {
    if (!mainGrid.hidden) renderCalendar();
  }, 60000);
}

async function reload() {
  events = await Store.getEvents();
  tasks = await Store.getTasks();
  settings = await Store.getSettings();
  if (await rolloverRecurringTasks(tasks)) tasks = await Store.getTasks();
}

// A recurring task's `deadline` is always "the next occurrence" — once that
// date is in the past, push it to the following occurrence and clear any
// stale scheduled slot, so a checked "Repeats weekly" task just keeps coming
// back on its own instead of needing to be recreated by hand.
async function rolloverRecurringTasks(taskList) {
  const today = U.dateOnly(now);
  let changed = false;
  for (const t of taskList) {
    if (!t.recurring || t.recurDay == null || !t.deadline) continue;
    const dl = U.dateOnly(new Date(t.deadline));
    if (dl < today) {
      const next = U.nextOccurrence(U.addDays(today, 1), t.recurDay);
      await Store.updateTask(t.id, { deadline: U.dateKey(next), scheduled: null });
      changed = true;
    }
  }
  return changed;
}

// Runs an action and shows a toast instead of crashing if it throws — used
// on every button/form that touches storage, since cloud calls can fail
// (offline, a blip) in a way local calls never do.
async function withErrorToast(fn) {
  try {
    await fn();
  } catch (err) {
    console.error(err);
    toast((err && err.message) || "Something went wrong. Please try again.");
  }
}

function render() {
  updateGreetingTitle();
  const hasData = events.length > 0 || tasks.length > 0;
  emptyState.hidden = hasData;
  mainGrid.hidden = !hasData;
  if (!hasData) {
    conflictBanner.hidden = true;
    return;
  }
  renderGreetingDetails();
  renderConflictBanner();
  renderCalendar();
  renderTaskList();
}

// ---------- greeting ----------
function greetingWord() {
  const h = now.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function updateGreetingTitle() {
  const name = currentSession ? Auth.displayName(currentSession) : "";
  $("greeting-title").textContent = name ? `${greetingWord()}, ${name}` : greetingWord();
}

function computeFreeMinutesToday() {
  const busy = Engine.getBusyIntervals(now, events, tasks, null);
  const free = Engine.getFreeIntervals(now, settings.workStart, settings.workEnd, busy, now);
  return free.reduce((sum, g) => sum + (g.end - g.start), 0);
}

function nearestDeadlineText() {
  const upcoming = tasks
    .filter((t) => t.deadline)
    .map((t) => ({ t, days: U.daysUntil(new Date(t.deadline), now) }))
    .filter((x) => x.days >= 0)
    .sort((a, b) => a.days - b.days);
  if (upcoming.length === 0) return null;
  const { days } = upcoming[0];
  if (days === 0) return "1 deadline today";
  if (days === 1) return "1 deadline tomorrow";
  return `1 deadline in ${days} days`;
}

function renderGreetingDetails() {
  const freeMin = computeFreeMinutesToday();
  const freeLabel = (freeMin / 60).toFixed(1).replace(/\.0$/, "") + "h";
  const deadlineText = nearestDeadlineText();
  let html = `${U.formatFullDate(now)} &middot; <b>${freeLabel}</b> free today`;
  if (deadlineText) html += ` &middot; ${deadlineText}`;
  $("greeting-subline").innerHTML = html;
  renderDayBar();
}

function buildDaySegments() {
  const { workStart, workEnd } = settings;
  const weekday = now.getDay();
  const dK = U.dateKey(now);
  const raw = [
    ...events
      .filter((e) => (e.recurring === false ? e.date === dK : e.day === weekday))
      .map((e) => ({ start: e.start, end: e.end, color: `var(--${e.category})` })),
    ...tasks
      .filter((t) => t.scheduled && t.scheduled.dateKey === dK)
      .map((t) => ({ start: t.scheduled.start, end: t.scheduled.end, color: "var(--accent)" })),
  ].sort((a, b) => a.start - b.start);

  const segs = [];
  let cursor = workStart;
  for (const item of raw) {
    const s = Math.max(item.start, workStart);
    const e = Math.min(item.end, workEnd);
    if (e <= cursor) continue;
    if (s > cursor) segs.push({ w: s - cursor, color: "var(--surface-2)" });
    segs.push({ w: e - Math.max(s, cursor), color: item.color });
    cursor = Math.max(cursor, e);
  }
  if (cursor < workEnd) segs.push({ w: workEnd - cursor, color: "var(--surface-2)" });
  return segs;
}

function renderDayBar() {
  const { workStart, workEnd } = settings;
  const total = workEnd - workStart;
  const segs = buildDaySegments();
  daybarEl.innerHTML = "";
  segs.forEach((seg, i) => {
    const div = document.createElement("i");
    div.style.width = `${(seg.w / total) * 100}%`;
    div.style.background = seg.color;
    div.style.animationDelay = `${i * 40}ms`;
    daybarEl.appendChild(div);
  });
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (nowMin >= workStart && nowMin <= workEnd) {
    const marker = document.createElement("div");
    marker.className = "now-marker";
    marker.style.left = `${((nowMin - workStart) / total) * 100}%`;
    daybarEl.appendChild(marker);
  }
  daybarLabels.innerHTML = "";
  const step = 120;
  for (let m = workStart; m < workEnd; m += step) {
    const span = document.createElement("span");
    span.textContent = U.minutesToLabel(m);
    daybarLabels.appendChild(span);
  }
  daybarWrap.hidden = false;
}

// ---------- conflict banner ----------
function renderConflictBanner() {
  const conflicts = Engine.findConflicts(tasks, events);
  if (conflicts.length === 0) {
    conflictBanner.hidden = true;
    return;
  }
  conflictBanner.hidden = false;
  const taskId = conflicts[0];
  const task = tasks.find((t) => t.id === taskId);
  $("conflict-banner-text").textContent =
    conflicts.length === 1
      ? `"${task.name}" now conflicts with your calendar.`
      : `${conflicts.length} scheduled tasks now conflict with your calendar.`;
  $("conflict-banner-fix").onclick = () =>
    withErrorToast(async () => {
      await Store.updateTask(taskId, { scheduled: null });
      await reload();
      render();
      if (task) computeRecommendationForTask({ ...task, scheduled: null });
    });
}

// ---------- calendar ----------
function renderCalendar() {
  calGrid.innerHTML = "";
  const weekStart = U.startOfWeek(now);
  const days = Array.from({ length: 7 }, (_, i) => U.addDays(weekStart, i));

  // corner
  calGrid.appendChild(el("div", "cal-corner"));

  days.forEach((d) => {
    const cell = el("div", "cal-daylabel" + (U.isSameDate(d, now) ? " today" : ""));
    const dow = el("div", "dow", U.DAY_NAMES[d.getDay()].toUpperCase());
    const dnum = el("div", "dnum", String(d.getDate()));
    cell.append(dow, dnum);
    calGrid.appendChild(cell);
  });

  // hour gutter
  const gutter = el("div", "cal-hours");
  const gutterBody = el("div", "cal-body");
  const { workStart, workEnd } = settings;
  const total = workEnd - workStart;
  for (let m = workStart; m < workEnd; m += 120) {
    const lbl = el("span", "hr-label", U.minutesToLabel(m));
    lbl.style.top = `${((m - workStart) / total) * 100}%`;
    gutterBody.appendChild(lbl);
  }

  // Live "now" marker — only meaningful because this view is always the
  // current week, so "today" is always one of the seven columns below.
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNowLine = nowMin >= workStart && nowMin <= workEnd;
  const nowTopPct = U.clamp(((nowMin - workStart) / total) * 100, 0, 100);
  if (showNowLine) {
    const nowLbl = el("span", "hr-label now-time", U.minutesToLabel(nowMin));
    nowLbl.style.top = `${nowTopPct}%`;
    gutterBody.appendChild(nowLbl);
  }

  gutter.appendChild(gutterBody);
  calGrid.appendChild(gutter);

  let evDelay = 0;
  days.forEach((d) => {
    const col = el("div", "cal-col");
    const body = el("div", "cal-body");
    const weekday = d.getDay();
    const dK = U.dateKey(d);

    const dayEvents = events
      .filter((e) => (e.recurring === false ? e.date === dK : e.day === weekday))
      .map((e) => ({ kind: "event", ...e }));
    const dayTasks = tasks
      .filter((t) => t.scheduled && t.scheduled.dateKey === dK)
      .map((t) => ({ kind: "task", id: t.id, start: t.scheduled.start, end: t.scheduled.end, title: t.name, category: "task" }));

    const dayItems = [...dayEvents, ...dayTasks].sort((a, b) => a.start - b.start || a.end - b.end);
    layoutOverlaps(dayItems);

    dayItems.forEach((item) => {
      const top = U.clamp(((item.start - workStart) / total) * 100, 0, 100);
      const height = Math.max(((item.end - item.start) / total) * 100, 4.5);
      const colWidth = 100 / item._cols;
      const block = el("div", `ev ${item.category}${item.kind === "event" && item.recurring === false ? " one-time" : ""}`);
      block.style.top = `${top}%`;
      block.style.height = `${height}%`;
      block.style.left = `${item._col * colWidth}%`;
      block.style.width = `calc(${colWidth}% - 4px)`;
      block.style.right = "auto";
      block.style.animationDelay = `${evDelay}ms`;
      evDelay += 25;
      block.appendChild(el("span", "t", item.title));
      block.appendChild(el("span", "m", U.rangeLabel(item.start, item.end)));
      block.tabIndex = 0;
      block.setAttribute("role", "button");
      block.setAttribute(
        "aria-label",
        `${item.title}, ${U.rangeLabel(item.start, item.end)}, ${item.kind === "event" ? item.category : "scheduled task"}. ${
          item.kind === "event" ? "Activate to edit." : "Activate to unschedule."
        }`
      );
      const activate = (e) => {
        e.stopPropagation();
        if (item.kind === "event") openEventModal({ existing: events.find((ev) => ev.id === item.id) });
        else withErrorToast(() => unscheduleTask(item.id));
      };
      block.addEventListener("click", activate);
      block.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activate(e);
        }
      });
      body.appendChild(block);
    });

    if (showNowLine && U.isSameDate(d, now)) {
      const nowLine = el("div", "cal-now-line");
      nowLine.style.top = `${nowTopPct}%`;
      body.appendChild(nowLine);
    }

    body.addEventListener("click", (e) => {
      const rect = body.getBoundingClientRect();
      const ratio = (e.clientY - rect.top) / rect.height;
      const minutes = Math.round((workStart + ratio * total) / 30) * 30;
      openEventModal({ prefill: { day: weekday, start: minutes, end: Math.min(minutes + 60, workEnd) } });
    });

    const addBtn = el("button", "cal-add-btn", `Add event — ${U.DAY_NAMES[weekday]}`);
    addBtn.type = "button";
    addBtn.addEventListener("click", () => {
      openEventModal({ prefill: { day: weekday, start: workStart, end: Math.min(workStart + 60, workEnd) } });
    });
    col.appendChild(addBtn);
    col.appendChild(body);
    calGrid.appendChild(col);
  });
}

// Assigns `_col` (0-based column index) and `_cols` (columns in that overlap
// cluster) to each item in a day, sorted by start, so overlapping events sit
// side by side instead of stacking on top of each other.
function layoutOverlaps(items) {
  let cluster = [];
  let clusterEnd = -Infinity;
  const clusters = [];
  for (const item of items) {
    if (cluster.length && item.start >= clusterEnd) {
      clusters.push(cluster);
      cluster = [];
      clusterEnd = -Infinity;
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  if (cluster.length) clusters.push(cluster);

  for (const grp of clusters) {
    const colEnds = [];
    for (const item of grp) {
      let placed = false;
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] <= item.start) {
          item._col = c;
          colEnds[c] = item.end;
          placed = true;
          break;
        }
      }
      if (!placed) {
        item._col = colEnds.length;
        colEnds.push(item.end);
      }
    }
    grp.forEach((item) => (item._cols = colEnds.length));
  }
}

async function unscheduleTask(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  if (!confirm(`Remove "${task.name}" from this time slot? The task stays in your list as unscheduled.`)) return;
  await Store.updateTask(taskId, { scheduled: null });
  await reload();
  render();
}

// ---------- task list ----------
function renderTaskList() {
  taskListEl.innerHTML = "";
  if (tasks.length === 0) {
    taskListEl.appendChild(el("div", "task-empty", "No tasks yet. Add one or use “Find a time” above."));
    return;
  }
  const conflicts = new Set(Engine.findConflicts(tasks, events));
  const sorted = [...tasks].sort((a, b) => {
    const pw = { high: 0, medium: 1, low: 2 };
    if (pw[a.priority] !== pw[b.priority]) return pw[a.priority] - pw[b.priority];
    const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
    const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
    return da - db;
  });

  sorted.forEach((task) => {
    const row = el("div", "task-item");
    const isConflict = conflicts.has(task.id);
    const chipStatus = isConflict ? "conflict" : task.scheduled ? "scheduled" : "pending";
    const chipIcon = isConflict ? conflictIconSvg() : task.scheduled ? checkIconSvg() : starIconSvg();

    const taskRow = el("div", "task-row");
    const chip = el("div", `task-icon-chip ${chipStatus}`);
    chip.innerHTML = chipIcon;
    taskRow.appendChild(chip);

    const left = el("div");
    const nameRow = el("div", "task-name");
    nameRow.appendChild(document.createTextNode(task.name));
    if (task.recurring) {
      const badge = el("span", "recur-badge");
      badge.innerHTML = repeatIconSvg();
      badge.title = "Repeats weekly";
      badge.setAttribute("aria-label", "Repeats weekly");
      nameRow.appendChild(badge);
    }
    left.appendChild(nameRow);
    const meta = el("div", "task-meta");
    meta.appendChild(el("span", `pill ${task.priority}`, capitalize(task.priority)));
    meta.appendChild(el("span", "mono", U.durationLabel(task.durationMinutes)));
    meta.appendChild(document.createTextNode("·"));
    meta.appendChild(el("span", "", deadlineMeta(task)));
    left.appendChild(meta);
    taskRow.appendChild(left);
    row.appendChild(taskRow);

    const right = el("div", "task-right");
    let statusText, statusClass;
    if (isConflict) {
      statusText = "Conflict";
      statusClass = "conflict";
    } else if (task.scheduled) {
      const d = new Date(task.scheduled.dateKey);
      statusText = `${U.DAY_NAMES[d.getDay()]} ${U.rangeLabel(task.scheduled.start, task.scheduled.end)}`;
      statusClass = "scheduled";
    } else {
      statusText = "Unscheduled";
      statusClass = "pending";
    }
    right.appendChild(el("div", `status-tag ${statusClass}`, statusText));

    const actions = el("div", "task-actions");
    if (!task.scheduled || isConflict) {
      const findBtn = iconButton(calendarIconSvg(), "Find a time");
      findBtn.addEventListener("click", () => computeRecommendationForTask(task));
      actions.appendChild(findBtn);
    }
    const delBtn = iconButton(trashIconSvg(), "Delete task");
    delBtn.addEventListener("click", () =>
      withErrorToast(async () => {
        if (!confirm(`Delete "${task.name}"?`)) return;
        await Store.removeTask(task.id);
        if (currentRecommendation && currentRecommendation.task.id === task.id) hideRecBlock();
        await reload();
        render();
      })
    );
    actions.appendChild(delBtn);
    right.appendChild(actions);
    row.appendChild(right);

    taskListEl.appendChild(row);
  });
}

function deadlineMeta(task) {
  if (!task.deadline) return "No deadline";
  const days = U.daysUntil(new Date(task.deadline), now);
  if (days < 0) return "Overdue";
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due ${U.formatShortDate(new Date(task.deadline))}`;
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------- recommendation ----------
function computeRecommendationForTask(task) {
  const result = Engine.findBestSlots(task, events, tasks, settings, now);
  visibleAltCount = 2;
  if (result.reason === "no-slot") {
    currentRecommendation = null;
    recBlock.hidden = false;
    recBlock.innerHTML = "";
    const msg = el(
      "div",
      "rec-empty",
      `No open slot big enough for "${task.name}" before its deadline. Try a shorter duration, a later deadline, or free up some time.`
    );
    recBlock.appendChild(msg);
    return;
  }
  currentRecommendation = { task, best: result.best, alternatives: result.alternatives, selected: result.best };
  renderRecBlock();
}

function hideRecBlock() {
  currentRecommendation = null;
  recBlock.hidden = true;
  recBlock.innerHTML = "";
}

function renderRecBlock() {
  if (!currentRecommendation) return;
  const { task, selected, alternatives } = currentRecommendation;
  recBlock.hidden = false;
  recBlock.innerHTML = "";

  const eyebrow = el("div", "rec-eyebrow");
  eyebrow.innerHTML =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" fill="currentColor"/></svg> Best time';
  recBlock.appendChild(eyebrow);

  const timeRow = el("div", "rec-time-row");
  timeRow.appendChild(el("span", "rec-day", U.DAY_NAMES_FULL[selected.date.getDay()]));
  timeRow.appendChild(el("span", "rec-time mono", U.rangeLabel(selected.start, selected.end)));
  recBlock.appendChild(timeRow);

  const taskLine = el("div", "rec-task");
  taskLine.innerHTML = `For <b>${escapeHtml(task.name)}</b> · ${U.durationLabel(task.durationMinutes)} · ${capitalize(
    task.priority
  )} priority${task.deadline ? ` · due ${U.formatShortDate(new Date(task.deadline))}` : ""}`;
  recBlock.appendChild(taskLine);

  const deadlineDate = task.deadline ? U.dateOnly(new Date(task.deadline)) : null;
  const reasons = Engine.buildReasons(selected, selected.date, task, now, deadlineDate);
  const whyList = el("ul", "why");
  reasons.forEach((r, i) => {
    const li = el("li");
    li.style.animationDelay = `${i * 60}ms`;
    li.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17L4 12" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    li.appendChild(document.createTextNode(r));
    whyList.appendChild(li);
  });
  recBlock.appendChild(whyList);

  if (alternatives.length > 0) {
    const altsBlock = el("div", "alts");
    altsBlock.appendChild(el("div", "alts-label", "Alternatives"));
    const altRow = el("div", "alt-row");
    const shown = alternatives.slice(0, visibleAltCount);
    shown.forEach((alt) => {
      const chip = el("button", "alt-chip" + (alt === selected ? " selected" : ""));
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(alt === selected));
      chip.appendChild(el("span", "d", U.DAY_NAMES[alt.date.getDay()]));
      chip.appendChild(document.createTextNode(" "));
      chip.appendChild(el("span", "t mono", U.rangeLabel(alt.start, alt.end)));
      chip.addEventListener("click", () => {
        currentRecommendation.selected = alt;
        renderRecBlock();
      });
      altRow.appendChild(chip);
    });
    altsBlock.appendChild(altRow);
    if (alternatives.length > visibleAltCount) {
      const more = el("button", "alt-more", "See more");
      more.type = "button";
      more.addEventListener("click", () => {
        visibleAltCount = alternatives.length;
        renderRecBlock();
      });
      altsBlock.appendChild(more);
    }
    recBlock.appendChild(altsBlock);
  }

  const acceptRow = el("div", "accept-row");
  const acceptBtn = el("button", "btn btn-primary", "Accept this time");
  acceptBtn.type = "button";
  acceptBtn.addEventListener("click", () => withErrorToast(acceptSlot));
  const dismissBtn = el("button", "btn btn-ghost", "Dismiss");
  dismissBtn.type = "button";
  dismissBtn.addEventListener("click", hideRecBlock);
  acceptRow.append(acceptBtn, dismissBtn);
  recBlock.appendChild(acceptRow);
}

async function acceptSlot() {
  if (!currentRecommendation) return;
  const { task, selected } = currentRecommendation;
  await Store.updateTask(task.id, {
    scheduled: { dateKey: U.dateKey(selected.date), start: selected.start, end: selected.end },
  });
  toast(`Scheduled "${task.name}" for ${U.DAY_NAMES[selected.date.getDay()]} ${U.rangeLabel(selected.start, selected.end)}`);
  hideRecBlock();
  await reload();
  render();
}

// ---------- modals: event ----------
function updateEventRecurringFields() {
  const recurring = $("ev-recurring").checked;
  $("ev-day-field").hidden = !recurring;
  $("ev-date-field").hidden = recurring;
}

function openEventModal({ existing = null, prefill = null } = {}) {
  const overlay = $("event-modal-overlay");
  $("event-modal-title").textContent = existing ? "Edit event" : "Add event";
  $("ev-id").value = existing ? existing.id : "";
  $("ev-title").value = existing ? existing.title : "";
  const day = existing ? existing.day : prefill ? prefill.day : now.getDay();
  $("ev-day").value = String(day);
  const isRecurring = existing ? existing.recurring !== false : true;
  $("ev-recurring").checked = isRecurring;
  $("ev-date").value = existing && existing.date ? existing.date : U.dateKey(U.nextOccurrence(now, day));
  updateEventRecurringFields();
  $("ev-category").value = existing ? existing.category : "fixed";
  $("ev-start").value = U.minutesToHm(existing ? existing.start : prefill ? prefill.start : 540);
  $("ev-end").value = U.minutesToHm(existing ? existing.end : prefill ? prefill.end : 600);
  $("ev-delete").hidden = !existing;
  overlay.hidden = false;
}
function closeEventModal() {
  $("event-modal-overlay").hidden = true;
}

async function onEventFormSubmit(e) {
  e.preventDefault();
  const id = $("ev-id").value;
  const start = U.hmToMinutes($("ev-start").value);
  const end = U.hmToMinutes($("ev-end").value);
  if (end <= start) {
    alert("End time must be after start time.");
    return;
  }
  const recurring = $("ev-recurring").checked;
  const data = {
    title: $("ev-title").value.trim() || "Untitled event",
    category: $("ev-category").value,
    start,
    end,
    recurring,
  };
  if (recurring) {
    data.day = Number($("ev-day").value);
    data.date = null;
  } else {
    const dateVal = $("ev-date").value || U.dateKey(now);
    data.date = dateVal;
    data.day = new Date(dateVal).getDay();
  }
  if (id) await Store.updateEvent(id, data);
  else await Store.addEvent(data);
  closeEventModal();
  await reload();
  render();
  if (currentRecommendation) renderRecBlock();
}

// ---------- modals: task ----------
function updateTaskRecurringFields() {
  const recurring = $("tk-recurring").checked;
  $("tk-deadline-field").hidden = recurring;
  $("tk-recur-day-field").hidden = !recurring;
}

function openTaskModal() {
  $("task-form").reset();
  setPrioritySelector("tk-priority", "medium");
  $("tk-recurring").checked = false;
  updateTaskRecurringFields();
  $("task-modal-overlay").hidden = false;
}
function closeTaskModal() {
  $("task-modal-overlay").hidden = true;
}
async function onTaskFormSubmit(e) {
  e.preventDefault();
  const name = $("tk-name").value.trim();
  if (!name) return;
  const recurring = $("tk-recurring").checked;
  const data = {
    name,
    durationMinutes: Number($("tk-duration").value),
    priority: getPrioritySelector("tk-priority"),
    preferredTimeOfDay: $("tk-preferred").value || null,
    recurring,
  };
  if (recurring) {
    const recurDay = Number($("tk-recur-day").value);
    data.recurDay = recurDay;
    data.deadline = U.dateKey(U.nextOccurrence(now, recurDay));
  } else {
    data.deadline = $("tk-deadline").value || null;
  }
  await Store.addTask(data);
  closeTaskModal();
  await reload();
  render();
  toast(recurring ? "Recurring task added — it renews itself every week" : "Task added");
}

// ---------- find-a-time form ----------
async function onFindTimeSubmit(e) {
  e.preventDefault();
  const name = $("ft-name").value.trim();
  if (!name) return;
  const draft = await Store.addTask({
    name,
    durationMinutes: Number($("ft-duration").value),
    priority: getPrioritySelector("ft-priority"),
    deadline: $("ft-deadline").value || null,
    preferredTimeOfDay: $("ft-preferred").value || null,
  });
  await reload();
  renderTaskList();
  computeRecommendationForTask(draft);
  $("find-time-form").reset();
  setPrioritySelector("ft-priority", "medium");
}

// ---------- priority selector helper ----------
function setPrioritySelector(containerId, value) {
  const container = $(containerId);
  container.dataset.value = value;
  container.querySelectorAll(".prio-btn").forEach((b) => b.classList.toggle("active", b.dataset.val === value));
}
function getPrioritySelector(containerId) {
  return $(containerId).dataset.value || "medium";
}
function wirePrioritySelector(containerId) {
  const container = $(containerId);
  container.querySelectorAll(".prio-btn").forEach((b) => {
    b.addEventListener("click", () => setPrioritySelector(containerId, b.dataset.val));
  });
}

// ---------- demo / reset ----------
async function tryDemo() {
  if (await Store.hasAnyData()) {
    if (!confirm("This will replace your current schedule and tasks with sample demo data. Continue?")) return;
  }
  const { events: de, tasks: dt } = generateDemoData(now);
  await Store.loadDemoData(de, dt);
  hideRecBlock();
  await reload();
  render();
  toast("Demo data loaded");
}

async function resetAll() {
  if (!confirm("This will permanently clear all your events and tasks. Continue?")) return;
  await Store.clearAll();
  hideRecBlock();
  await reload();
  render();
  toast("Cleared");
}

// ---------- theme ----------
function getSystemTheme() {
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function getStoredTheme() {
  try {
    return localStorage.getItem("workpulse.theme");
  } catch (e) {
    return null;
  }
}
function setStoredTheme(t) {
  try {
    localStorage.setItem("workpulse.theme", t);
  } catch (e) {}
}
function sunIconSvg() {
  return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="4.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 2V4.5M12 19.5V22M4.2 4.2L6 6M18 18L19.8 19.8M2 12H4.5M19.5 12H22M4.2 19.8L6 18M18 6L19.8 4.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
}
function moonIconSvg() {
  return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
}
function updateThemeButton() {
  const btn = $("btn-theme-toggle");
  const effective = getStoredTheme() || getSystemTheme();
  // Icon shows the theme a click will switch TO.
  btn.innerHTML = effective === "dark" ? sunIconSvg() : moonIconSvg();
  btn.title = effective === "dark" ? "Switch to light mode" : "Switch to dark mode";
}
function toggleTheme() {
  const current = getStoredTheme() || getSystemTheme();
  const next = current === "dark" ? "light" : "dark";
  setStoredTheme(next);
  document.documentElement.setAttribute("data-theme", next);
  updateThemeButton();
}

// ---------- account / auth ----------
function renderAccountArea() {
  const area = $("account-area");
  area.innerHTML = "";
  if (!currentSession) {
    const btn = el("button", "btn btn-ghost", "Sign in");
    btn.type = "button";
    btn.addEventListener("click", () => { window.location.href = "signin.html"; });
    area.appendChild(btn);
    return;
  }
  const name = Auth.displayName(currentSession);
  const wrap = el("div", "account-chip-wrap");
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "account-chip";
  chip.innerHTML = `<span class="account-avatar">${escapeHtml(name.charAt(0).toUpperCase())}</span><span>${escapeHtml(
    name
  )}</span>`;
  const menu = el("div", "account-menu");
  menu.hidden = true;
  const signOutBtn = el("button", "account-menu-item", "Sign out");
  signOutBtn.type = "button";
  signOutBtn.addEventListener("click", () => withErrorToast(Auth.signOut));
  menu.appendChild(signOutBtn);
  chip.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
  });
  document.addEventListener("click", () => (menu.hidden = true), { once: true });
  wrap.append(chip, menu);
  area.appendChild(wrap);
}

function wireAuth() {
  Auth.onAuthChange((session) => {
    currentSession = session;
    renderAccountArea();
    if (session) {
      Store.useCloudBackend(session.user.id);
    } else {
      Store.useLocalBackend();
    }
    withErrorToast(async () => {
      hideRecBlock();
      await reload();
      render();
      await handleEntryParams();
    });
  });
}

// Lets landing.html hand off straight into the right state: ?demo=1 loads
// sample data immediately. ?auth=signin/signup is kept only as a redirect to
// the real signin.html/signup.html pages, for any old link still pointing here.
// Runs once, right after the first real render, so it never races the
// initial local/cloud data load.
let handledEntryParams = false;
async function handleEntryParams() {
  if (handledEntryParams) return;
  handledEntryParams = true;
  const params = new URLSearchParams(window.location.search);
  const demo = params.get("demo");
  const auth = params.get("auth");
  if ((auth === "signin" || auth === "signup") && !currentSession) {
    window.location.href = auth === "signup" ? "signup.html" : "signin.html";
    return;
  }
  if (demo === "1" && !currentSession) {
    await tryDemo();
  }
  if (params.has("demo") || params.has("auth")) {
    const url = new URL(window.location.href);
    url.searchParams.delete("demo");
    url.searchParams.delete("auth");
    window.history.replaceState({}, "", url);
  }
}

// ---------- small DOM helpers ----------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function iconButton(svg, label) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "icon-btn";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.innerHTML = svg;
  return btn;
}
function calendarIconSvg() {
  return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M3 10H21M8 3V6M16 3V6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
}
function trashIconSvg() {
  return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M4 7H20M9 7V4.5C9 4 9.4 3.5 10 3.5H14C14.6 3.5 15 4 15 4.5V7M6 7L7 20C7 20.5 7.5 21 8 21H16C16.5 21 17 20.5 17 20L18 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function checkIconSvg() {
  return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M20 6L9 17L4 12" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function starIconSvg() {
  return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" fill="currentColor"/></svg>';
}
function repeatIconSvg() {
  return '<svg width="11" height="11" viewBox="0 0 24 24" fill="none"><path d="M17 2L21 6L17 10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 12V10C3 7.8 4.8 6 7 6H21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 22L3 18L7 14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M21 12V14C21 16.2 19.2 18 17 18H3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function conflictIconSvg() {
  return '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 3L22 20H2L12 3Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10V14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1" fill="currentColor"/></svg>';
}
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

// ---------- wiring ----------
function wireStaticEvents() {
  updateThemeButton();
  $("btn-theme-toggle").addEventListener("click", toggleTheme);
  $("btn-try-demo").addEventListener("click", () => withErrorToast(tryDemo));
  $("btn-try-demo-2").addEventListener("click", () => withErrorToast(tryDemo));
  $("btn-reset").addEventListener("click", () => withErrorToast(resetAll));
  $("btn-add-event").addEventListener("click", () => openEventModal({}));
  $("btn-add-event-2").addEventListener("click", () => openEventModal({}));
  $("btn-new-task").addEventListener("click", openTaskModal);

  $("event-form").addEventListener("submit", (e) => withErrorToast(() => onEventFormSubmit(e)));
  $("ev-recurring").addEventListener("change", updateEventRecurringFields);
  $("event-modal-cancel").addEventListener("click", closeEventModal);
  $("ev-delete").addEventListener("click", () =>
    withErrorToast(async () => {
      const id = $("ev-id").value;
      if (!id) return;
      if (!confirm("Delete this event?")) return;
      await Store.removeEvent(id);
      closeEventModal();
      await reload();
      render();
    })
  );
  $("event-modal-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeEventModal();
  });

  $("task-form").addEventListener("submit", (e) => withErrorToast(() => onTaskFormSubmit(e)));
  $("tk-recurring").addEventListener("change", updateTaskRecurringFields);
  $("task-modal-cancel").addEventListener("click", closeTaskModal);
  $("task-modal-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeTaskModal();
  });

  $("find-time-form").addEventListener("submit", (e) => withErrorToast(() => onFindTimeSubmit(e)));
  wirePrioritySelector("ft-priority");
  wirePrioritySelector("tk-priority");

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeEventModal();
      closeTaskModal();
    }
  });
}

init();
