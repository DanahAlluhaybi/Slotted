import { addDays, dateKey, hmToMinutes } from "./utils.js";

// Realistic sample data: a university student juggling classes, a part-time
// job, meetings and a few real tasks with deadlines. Deadlines are computed
// relative to "now" so the demo always feels current, whatever day it's opened.
export function generateDemoData(now) {
  const events = [
    { day: 0, start: hmToMinutes("09:00"), end: hmToMinutes("10:30"), title: "Data Structures", category: "class" },
    { day: 0, start: hmToMinutes("14:00"), end: hmToMinutes("18:00"), title: "Front desk shift", category: "work" },

    { day: 1, start: hmToMinutes("11:00"), end: hmToMinutes("13:00"), title: "Databases Lab", category: "class" },
    { day: 1, start: hmToMinutes("13:30"), end: hmToMinutes("14:00"), title: "Team standup", category: "meeting" },
    { day: 1, start: hmToMinutes("15:00"), end: hmToMinutes("19:00"), title: "Front desk shift", category: "work" },

    { day: 2, start: hmToMinutes("09:00"), end: hmToMinutes("10:30"), title: "Algorithms", category: "class" },
    { day: 2, start: hmToMinutes("12:00"), end: hmToMinutes("12:30"), title: "Advisor meeting", category: "meeting" },

    { day: 3, start: hmToMinutes("11:00"), end: hmToMinutes("12:30"), title: "Databases", category: "class" },
    { day: 3, start: hmToMinutes("14:00"), end: hmToMinutes("18:00"), title: "Front desk shift", category: "work" },

    { day: 4, start: hmToMinutes("09:00"), end: hmToMinutes("11:00"), title: "Algorithms Lab", category: "class" },
    { day: 4, start: hmToMinutes("16:00"), end: hmToMinutes("17:00"), title: "Career fair prep", category: "meeting" },

    { day: 6, start: hmToMinutes("13:00"), end: hmToMinutes("15:00"), title: "Family lunch", category: "personal" },
  ];

  const tasks = [
    {
      name: "Graduation Project — Chapter 3 draft",
      durationMinutes: 180,
      priority: "high",
      deadline: dateKey(addDays(now, 2)),
      preferredTimeOfDay: null,
    },
    {
      name: "Study Deep Learning",
      durationMinutes: 120,
      priority: "high",
      deadline: dateKey(addDays(now, 2)),
      preferredTimeOfDay: "afternoon",
    },
    {
      name: "Prepare career fair resume",
      durationMinutes: 60,
      priority: "medium",
      deadline: dateKey(addDays(now, 3)),
      preferredTimeOfDay: null,
    },
    {
      name: "Read Databases — Ch.5",
      durationMinutes: 90,
      priority: "low",
      deadline: null,
      preferredTimeOfDay: null,
    },
  ];

  return { events, tasks };
}
