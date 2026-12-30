# Overload

A small phone app (an installable PWA) that does one thing: it tells you what to lift today and
what weight and reps to aim for, so you keep progressively overloading. It works with any
split (templates for PPLUL A/B, Upper/Lower and Full body) plus an optional weekly cardio checklist,
with planned deload weeks. It's a slimmed-down derivative of [openGym](https://github.com/DuarteSantos8/openGym).

- **Today**: shows which day of the rotation is next (it follows what you logged, not the
  calendar), with per-exercise targets, this week's cardio as a checklist, and a quick bodyweight entry.
- **Cardio** (optional, on/off in Settings → Training or Edit program): up to 7 planned sessions a
  week, each a type (run, bike, swim, row, walk or other) with an optional planned distance and/or time
  and notes, e.g. three runs and a spin bike. Marking one done asks what you actually did (distance,
  time or both). The **+** on the card adds an unplanned session for the week, shown as a dashed extra.
  The checklist resets every Monday.
- **Routines** (optional): stretching, mobility or prehab you follow along with. Each routine has
  a weekly target (e.g. 5× a week) and shows on Today with this week's days, "3/5 this week" and a
  streak of weeks you hit it. Tap the circle to tick it off, or ▶ to follow it with the guided timer.
  See [Routines](#routines).
- **Workout**: set rows come prefilled with the target. Tap ✓ as you go and adjust with the ± buttons.
  **Skip today** sets an exercise aside (it isn't saved, and its next target is unchanged), and
  **Add exercise** adds one for this session only: it keeps its own progression by name, and the
  program doesn't change.
- **Progression** (double progression): hit the top of the rep range on every set and the weight
  goes up by `Increment`. Otherwise, beat last time by one rep in total, worked across the
  sets (5/4/4 → 5/5/4 → 5/5/5 → 6/5/5 → 6/6/5). Two sessions in a row under the range trigger a drop of 10%.
- **Blocks**: 3 build weeks then 1 deload week by default (2:1–6:1 or off in Settings). In a deload
  week you do half the sets at the same weight with RIR +2, and planned cardio distances and times are
  cut to 70%. **Customize deload** in Settings changes the length (1–2 weeks), sets, weight, extra
  RIR and cardio distance/time. Deload sessions never count toward progression.
- **History**: a lift/cardio heatmap with deload weeks marked, plus per-exercise charts (top set,
  estimated 1RM, volume). Any logged workout can be edited (weights, reps, ticks, date) and next
  targets follow straight away.
- **Units**: lb or kg. Switching converts every logged and planned weight, and maps increments
  to the matching plate step (5 lb → 2.5 kg). Cardio distances are shown in km or miles (Settings → Data, km by default);
  distances are always stored in km, so switching converts nothing.
- **Body**: a bodyweight trend with a 7-day average, and a muscle map of recent training.
- Data is stored on the device first, and it works offline. Sync through Supabase is optional.

## Programs

**Build or edit in the app:** Settings → **Edit program** (or **Build a program** on a fresh
install). Start from a template (Push/Pull/Legs + Upper/Lower A/B, Upper/Lower 4×, Full body 3×, or
blank), then add, remove, reorder and copy days and exercises. **Add exercise** searches about
4,000 exercises from openGym's catalogue (`src/data/exercises.json`, rebuilt with
`node scripts/build-exercises.mjs`), and each one comes with its muscles. If you rename an
exercise that has logged history, saving asks whether to move the history to the new name.

**Or ask an AI:** Settings → **Build with AI** → **Copy AI prompt**, paste it into any AI chat, answer
its questions, then **Paste program** with its reply. The prompt explains the JSON format and
includes your current program, so the AI can change it rather than starting over. You see the
usual import preview before anything changes.

**Or import a file:** Settings → **Import**. JSON, `.xlsx` and `.csv` are accepted. Templates:
[`examples/`](examples), or download the Excel template from Settings.

Spreadsheet format: one row per exercise. `Muscles` is optional: blank ones are filled in by
matching the exercise name against the library, and gym shorthand like DB, BB, OHP, RDL and
"Lat Raise" is understood. The import preview says how many it filled in and lists any it
couldn't match.

| Week | Day | DayName | Order | Exercise | Sets | Reps | RIR | Increment | StartWeight | HitsToProgress | Muscles | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A | 1 | Push A | 1 | Barbell Bench Press | 3 | 6-8 | 2 | 5 | 135 | 1 | chest, triceps | |

Optional sheets: `Settings` with `Build` (0 = no blocks), `Deload` (weeks), `DeloadSets`,
`DeloadWeight` and `DeloadRun` (percent), `DeloadRIR` (extra reps in reserve) and `Runs` (cardio on/off), and
`Cardio` (or `Runs`) with one row per weekly session: `Name`, `Type` (run, bike, swim, row, walk; run when blank), `Km` and `Min` (both optional), `Notes`. A file without cardio info
keeps your current cardio plan. Set `Increment` to 0 for exercises where you progress by reps only. If a file has any invalid rows, none of it is
imported, and you get a list of the errors by row number.

Re-importing a program keeps your history. Exercises are matched by name, so their progression
carries on.

## Routines

Settings → **Routines** → **New routine** opens a blank routine to fill in. Each step is a **timed hold** or **reps**, with sets, "each side", an optional "shown as"
text (e.g. `45–60 s / side`; the timer uses the seconds), a how-to cue and an area tag. Steps marked
**In the quick version** make up a short version for busy days. A routine can run several
**rounds** as a circuit.

The guided timer counts a get-ready lead-in before each exercise (5 s between sides and sets), then the
hold, with beeps on the last 3 seconds, vibration (Android) and spoken exercise names (the speaker
button mutes them). Rep steps wait for **Done**. Pause, +15 s, back and skip are always there, and the
screen stays on. Finishing logs the routine for today. Stopping part-way can log what you did
("4 of 11 exercises"), and **Already did it? Mark done** logs it without the timer.

Routines can also be pasted as JSON (Settings → Routines → **Paste JSON**), one or a list, in this
format:

```json
{ "name": "Mobility", "perWeek": 5, "rounds": 1, "prep": 10,
  "steps": [{ "name": "Couch stretch", "kind": "hold", "seconds": 45, "sides": 2,
              "dose": "45–60 s / side", "tag": "hip flexors", "cue": "Squeeze the glute", "quick": true }],
  "tips": ["Breathe slowly"] }
```

Logged routines appear in History (a dot on the heatmap and a **Routines** tab), and sync with the
rest of your data as `routines` and `routineLogs` in the account document.

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # vitest: progression, blocks, rotation, import, merge, …
npm run e2e      # Playwright at phone size in your installed Edge, against a fake Supabase
npm run build
node scripts/make-icons.mjs   # regenerate the PWA icons
```

## Deploy (free): Vercel + Supabase

1. **Supabase** (optional, needed for sync): create a free project. In the SQL Editor, run
   [`supabase/schema.sql`](supabase/schema.sql). Copy the Project URL and the anon key from
   Project Settings → API. Sign-in is by email and password, typed straight into the app, so it
   needs no email provider and works in an iPhone home-screen install.
2. **Vercel**: push this repo to GitHub, then import it at vercel.com/new. Vite is detected
   automatically. Add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
   and deploy. Every push to `main` redeploys.
3. On your phone, open the URL, then Share → **Add to Home Screen**.

Accounts are invite-only. The app has no sign-up screen, but the anon key is public, so also
turn off "Allow new users to sign up" in Supabase (Authentication → Sign In / Providers →
Email); otherwise anyone could create an account through the API. Set the minimum password
length to 8 on the same page. Add people with Authentication → Users → Add user → Create new
user, with a temporary password and **Auto Confirm User** ticked; they can change it in
Settings. If someone forgets theirs, set a new one in the SQL Editor:
`update auth.users set encrypted_password = extensions.crypt('new password', extensions.gen_salt('bf')) where email = 'them@example.com';`
Each person gets
their own data, which row-level security keeps separate, capped at 1 MB per account
(`doc_max_1mb` in `supabase/schema.sql`). Free Supabase projects pause after a week with no
traffic. Regular use keeps yours awake, and a paused project can be resumed from the dashboard.

Without the Supabase variables, the app runs in local-only mode. Use **Export backup** in
Settings to keep a copy of your data.

## License

AGPL-3.0-or-later, the same as openGym. See [NOTICE.md](NOTICE.md).
