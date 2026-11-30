# Slotted

**Know exactly when you'll get it done.**

Slotted reads your fixed commitments (classes, shifts, standing meetings), then finds the best open time for everything else and tells you **why** in plain words. No employer license, no calendar migration.

## How it works

1. **Add your fixed week:** the things that never move.
2. **Add a task:** a name, a duration, and an optional deadline and preferred time of day.
3. **Accept the best time:** Slotted shows the top slot, the reasons behind it, and alternatives. Accept in one click.

## The scheduling engine

The core is a **deterministic, explainable** engine (`js/engine.js`), not a black box:

- Builds each day's **busy intervals** from recurring and one-time events plus already scheduled tasks, and merges overlaps
- Computes real **free time** inside your working hours
- Generates candidate slots and **scores** them with a transparent weighted formula: deadline urgency, task priority, how soon the slot is, fit with your preferred time of day, and how tightly the task fits the open block
- Returns the best slots with **human-readable reasons** ("2h uninterrupted block", "Within your preferred afternoon hours")
- **Detects conflicts** so nothing is ever double-booked

## Features

- Explainable recommendations with alternatives
- Conflict detection across commitments and scheduled tasks
- Accounts with sign-up, sign-in, and password reset (Supabase Auth)
- Data protected per user with Row Level Security
- **Demo mode** with sample data, no account needed
- Works offline in local mode if the cloud is unreachable
- Light and dark themes

## Tech stack

Vanilla JavaScript (ES modules), HTML, CSS, Supabase (Auth + Postgres with Row Level Security)

## Run locally

No build step. Serve the folder with any static server:

```bash
npx serve .
```

Then open `landing.html`, or `index.html` to go straight to the app. To use accounts, create a Supabase project, run `supabase_schema.sql` and then `supabase_migration_v2.sql`, and put your project URL and publishable key in `js/supabaseClient.js`.

## Project structure

```
js/engine.js          scheduling engine (free time, scoring, reasons, conflicts)
js/app.js             app UI and state
js/auth.js            Supabase Auth wrapper
js/cloudStore.js      cloud sync
js/demoData.js        sample data for demo mode
supabase_schema.sql   database schema and RLS policies
```
