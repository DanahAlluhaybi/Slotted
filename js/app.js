import * as U from "./utils.js";
import * as Store from "./store.js";
import * as Engine from "./engine.js";
import { generateDemoData } from "./demoData.js";

const now = new Date();

let events = [];
let tasks = [];
let settings = Store.getSettings();
let currentRecommendation = null; // { task, best, alternatives, selected }
let visibleAltCount = 2;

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
  reload();
  wireStaticEvents();
  render();
}

function reload() {
  events = Store.getEvents();
  tasks = Store.getTasks();
  settings = Store.getSettings();
}

function render() {
  const hasData = events.length > 0 || tasks.length > 0;
  emptyState.hidden = hasData;
  mainGrid.hidden = !hasData;
  if (!hasData) {
    conflictBanner.hidden = true;
    return;
  }
  renderGreeting();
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

function renderGreeting() {
  $("greeting-title").textContent = greetingWord();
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
      .filter((e) => e.day === weekday)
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
  $("conflict-banner-fix").onclick = () => {
    Store.updateTask(taskId, { scheduled: null });
    reload();
    render();
    if (task) computeRecommendationForTask({ ...task, scheduled: null });
  };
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
  gutter.appendChild(gutterBody);
  calGrid.appendChild(gutter);

  let evDelay = 0;
  days.forEach((d) => {
    const col = el("div", "cal-col");
    const body = el("div", "cal-body");
    const weekday = d.getDay();
    const dK = U.dateKey(d);

    const dayEvents = events
      .filter((e) => e.day === weekday)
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
      const block = el("div", `ev ${item.category}`);
      block.style.top = `${top}%`;
      block.style.height = `${height}%`;
      block.style.left = `${item._col * colWidth}%`;
      block.style.width = `calc(${colWidth}% - 4px)`;
      block.style.right = "auto";
      block.style.animationDelay = `${evDelay}ms`;
      evDelay += 25;
      block.appendChild(el("span", "t", item.title));
      block.appendChild(el("span", "m", U.rangeLabel(item.start, item.end)));
      block.addEventListener("click", (e) => {
        e.stopPropagation();
        if (item.kind === "event") openEventModal({ existing: events.find((ev) => ev.id === item.id) });
        else unscheduleTask(item.id);
      });
      body.appendChild(block);
    });

    body.addEventListener("click", (e) => {
      const rect = body.getBoundingClientRect();
      const ratio = (e.clientY - rect.top) / rect.height;
      const minutes = Math.round((workStart + ratio * total) / 30) * 30;
      openEventModal({ prefill: { day: weekday, start: minutes, end: Math.min(minutes + 60, workEnd) } });
    });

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

function unscheduleTask(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return;
  if (!confirm(`Remove "${task.name}" from this time slot? The task stays in your list as unscheduled.`)) return;
  Store.updateTask(taskId, { scheduled: null });
  reload();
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
    const left = el("div");
    left.appendChild(el("div", "task-name", task.name));
    const meta = el("div", "task-meta");
    meta.appendChild(el("span", `pill ${task.priority}`, capitalize(task.priority)));
    meta.appendChild(el("span", "mono", U.durationLabel(task.durationMinutes)));
    meta.appendChild(document.createTextNode("·"));
    meta.appendChild(el("span", "", deadlineMeta(task)));
    left.appendChild(meta);
    row.appendChild(left);

    const right = el("div", "task-right");
    const isConflict = conflicts.has(task.id);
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
    delBtn.addEventListener("click", () => {
      if (!confirm(`Delete "${task.name}"?`)) return;
      Store.removeTask(task.id);
      if (currentRecommendation && currentRecommendation.task.id === task.id) hideRecBlock();
      reload();
      render();
    });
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
      const chip = el("div", "alt-chip" + (alt === selected ? " selected" : ""));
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
  acceptBtn.addEventListener("click", () => acceptSlot());
  const dismissBtn = el("button", "btn btn-ghost", "Dismiss");
  dismissBtn.type = "button";
  dismissBtn.addEventListener("click", hideRecBlock);
  acceptRow.append(acceptBtn, dismissBtn);
  recBlock.appendChild(acceptRow);
}

function acceptSlot() {
  if (!currentRecommendation) return;
  const { task, selected } = currentRecommendation;
  Store.updateTask(task.id, {
    scheduled: { dateKey: U.dateKey(selected.date), start: selected.start, end: selected.end },
  });
  toast(`Scheduled "${task.name}" for ${U.DAY_NAMES[selected.date.getDay()]} ${U.rangeLabel(selected.start, selected.end)}`);
  hideRecBlock();
  reload();
  render();
}

// ---------- modals: event ----------
function openEventModal({ existing = null, prefill = null } = {}) {
  const overlay = $("event-modal-overlay");
  $("event-modal-title").textContent = existing ? "Edit event" : "Add event";
  $("ev-id").value = existing ? existing.id : "";
  $("ev-title").value = existing ? existing.title : "";
  $("ev-day").value = String(existing ? existing.day : prefill ? prefill.day : now.getDay());
  $("ev-category").value = existing ? existing.category : "class";
  $("ev-start").value = U.minutesToHm(existing ? existing.start : prefill ? prefill.start : 540);
  $("ev-end").value = U.minutesToHm(existing ? existing.end : prefill ? prefill.end : 600);
  $("ev-delete").hidden = !existing;
  overlay.hidden = false;
}
function closeEventModal() {
  $("event-modal-overlay").hidden = true;
}

function onEventFormSubmit(e) {
  e.preventDefault();
  const id = $("ev-id").value;
  const start = U.hmToMinutes($("ev-start").value);
  const end = U.hmToMinutes($("ev-end").value);
  if (end <= start) {
    alert("End time must be after start time.");
    return;
  }
  const data = {
    title: $("ev-title").value.trim() || "Untitled event",
    day: Number($("ev-day").value),
    category: $("ev-category").value,
    start,
    end,
  };
  if (id) Store.updateEvent(id, data);
  else Store.addEvent(data);
  closeEventModal();
  reload();
  render();
  if (currentRecommendation) renderRecBlock();
}

// ---------- modals: task ----------
function openTaskModal() {
  $("task-form").reset();
  setPrioritySelector("tk-priority", "medium");
  $("task-modal-overlay").hidden = false;
}
function closeTaskModal() {
  $("task-modal-overlay").hidden = true;
}
function onTaskFormSubmit(e) {
  e.preventDefault();
  const name = $("tk-name").value.trim();
  if (!name) return;
  Store.addTask({
    name,
    durationMinutes: Number($("tk-duration").value),
    priority: getPrioritySelector("tk-priority"),
    deadline: $("tk-deadline").value || null,
    preferredTimeOfDay: $("tk-preferred").value || null,
  });
  closeTaskModal();
  reload();
  render();
  toast("Task added");
}

// ---------- find-a-time form ----------
function onFindTimeSubmit(e) {
  e.preventDefault();
  const name = $("ft-name").value.trim();
  if (!name) return;
  const draft = Store.addTask({
    name,
    durationMinutes: Number($("ft-duration").value),
    priority: getPrioritySelector("ft-priority"),
    deadline: $("ft-deadline").value || null,
    preferredTimeOfDay: $("ft-preferred").value || null,
  });
  reload();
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
function tryDemo() {
  if (Store.hasAnyData()) {
    if (!confirm("This will replace your current schedule and tasks with sample demo data. Continue?")) return;
  }
  const { events: de, tasks: dt } = generateDemoData(now);
  Store.loadDemoData(de, dt);
  hideRecBlock();
  reload();
  render();
  toast("Demo data loaded");
}

function resetAll() {
  if (!confirm("This will permanently clear all your events and tasks. Continue?")) return;
  Store.clearAll();
  hideRecBlock();
  reload();
  render();
  toast("Cleared");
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
  $("btn-try-demo").addEventListener("click", tryDemo);
  $("btn-try-demo-2").addEventListener("click", tryDemo);
  $("btn-reset").addEventListener("click", resetAll);
  $("btn-add-event").addEventListener("click", () => openEventModal({}));
  $("btn-add-event-2").addEventListener("click", () => openEventModal({}));
  $("btn-new-task").addEventListener("click", openTaskModal);

  $("event-form").addEventListener("submit", onEventFormSubmit);
  $("event-modal-cancel").addEventListener("click", closeEventModal);
  $("ev-delete").addEventListener("click", () => {
    const id = $("ev-id").value;
    if (!id) return;
    if (!confirm("Delete this event?")) return;
    Store.removeEvent(id);
    closeEventModal();
    reload();
    render();
  });
  $("event-modal-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeEventModal();
  });

  $("task-form").addEventListener("submit", onTaskFormSubmit);
  $("task-modal-cancel").addEventListener("click", closeTaskModal);
  $("task-modal-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeTaskModal();
  });

  $("find-time-form").addEventListener("submit", onFindTimeSubmit);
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
