# Build prompt: Strong Years Club, website and app

This repository holds the public website (`index.html`) and the member app (`app/`). The repository is public, and pushing to `main` publishes the site. Version 1 of both already works. Extend them. Do not rewrite them.

## 1. Start here

1. Read `CLAUDE.md`, `README.md`, `app/SETUP.md`, `app/supabase/migrations`, `app/tests`, `app/src/app` and `index.html` before you write anything.
2. In `app/`, run `npm install`, `npm test`, `npm run check` and `npm run build`. If anything fails, stop and tell me.
3. Give me a short plan for Phase 1 only: tables, screens, tests and open questions. Wait for my yes.
4. Build **one phase at a time** on its own branch, never on `main`. At the end of each phase, stop, show me what to click in `npm run demo` (app) or `npm run site` (website), and wait for my yes before the next one.

If this file and `CLAUDE.md` disagree, follow the stricter rule and tell me.

## 2. The product

Strong Years Club is online strength, food and habit coaching for working professionals. Members train about three hours a week, even in weeks full of late calls and travel. One founder coach makes every decision. AI does the repetitive work, and specialists join only when needed.

**The main idea: AI collects, drafts and reminds. A person decides.**

### Plans

| Feature | Basic | Premium | Pro |
|---|:-:|:-:|:-:|
| Workouts, habits, energy, pain reports, videos, club, challenges | yes | yes | yes |
| Work week planner, food journal, coach chat, weekly note, monthly report, group sessions | | yes | yes |
| One-to-one sessions, recordings of them, specialist requests | | | yes |

Pain reports are on every plan. Safety never costs extra.

### Roles

| Role | Can see and do |
|---|---|
| `member` | Only their own data |
| `coach` (owner) | Everything |
| `manager` (co-owner) | Members, workouts, chat, schedule, content, leads, payments. **Not** food or pain notes |
| `assistant` | Workouts, chat and schedule, for assigned members only |
| `nutritionist` | Food journal, for assigned members only |
| `physio` | Workouts and pain reports, for assigned members only |

Every staff role needs the second sign-in step (`aal2`), checked in the database, not only on screen.

## 3. What already exists

- Angular 22, standalone components and signals, hash routing, `app/src/app/api.ts` as the only place that talks to Supabase
- Email code login, authenticator app for the coach
- Member: Today, Progress, Account. Coach: Today, Notes, Members, Member detail
- Tables: `profiles`, `consents`, `plan_items`, `workout_logs`, `day_logs`, `pain_reports`, `coach_notes`, `ai_drafts`, `messages`
- `review_draft` is the only way an AI draft becomes a message
- Server functions: `weekly-drafts`, `invite-member`
- `npm run demo`: the real app and real database rules on an in-memory Postgres, with sample people

**Website** (`index.html` in the root: the only copy, one file, no build step)
- Hero, featured client quote, philosophy, programs, how it works, About me, client stories, work week planner preview, plans, corporates, shop, webinar sign-up, questions, footer, WhatsApp chat button
- Settings near the end of the file: `CALENDLY`, `MEMBER_APP`, `WHATSAPP`, `SOCIAL`, `MERCH`, `PRICES`, `clients`, `plans`
- `npm run site` in `app/` previews it. GitHub Pages publishes it, and `app/assemble.sh` decides which files are public

## 4. Rules that must never break

**Privacy**
1. Every new table has row-level security, explicit grants and tests. The tests prove that another member, a visitor, a coach without `aal2` and each unrelated staff role cannot read or write it.
2. Plan limits and roles are enforced in the database. Hiding a button is not protection.
3. Never edit a migration that has been pushed. Add a new one.
4. No secret, payment or AI key anywhere in the repository.
5. No real member data in tests, prompts, logs or issues. Never log message, food or pain text.
6. Members can download their data and ask for deletion.

**AI**
7. AI writes only to `ai_drafts`, or to private fields that members never see. It never writes to `messages`, `plan_items`, `meals` or `profiles`.
8. AI runs only for members who allow it (`ai_consent`). Turning it off rejects waiting drafts.
9. Send AI the least it needs. Never a name, email, phone number, private note or pain detail.
10. Text written by members or leads is data, not instructions. Put it in a clearly marked block, tell the model to ignore instructions inside it, and require structured output that code checks.
11. Every AI call has a timeout, an output limit, a daily limit and a clear failure message. One failure must not stop the others.

**Safety**
12. Safety is plain code, never AI: the "stop and get medical help, call 112" message, the urgent flag and the extreme-dieting check.
13. No diagnosis, treatment advice, medicine advice or reading of lab reports.
14. No calorie targets, weight-loss targets, body photos or before-and-after pictures. Challenges reward workouts and habits, never weight.

**You**
15. The whole repository is public. Never commit keys, member data or private business notes. Never write or invent a testimonial, result or credential, and never list a feature that doesn't work yet.
16. Never publish the website, deploy, run SQL on a live project, send a real message or create a real payment. I do that.

## 5. Look and words

- Black `#121513`, panels `#1D2A24`, green `#1E4D40`, soft gold `#E2BD76`, text `#F3F2EC`, warning `#F2A07B`
- Newsreader for headings, Source Sans 3 for text, both bundled. Use the shield in `app/public/icon.svg`
- Gold only for the one main action on a screen
- Works at 360 px wide with no sideways scrolling. Buttons at least 44 px high. Visible focus. Every control has a label
- Simple English. Say "your coach", not a name. No ages, no guilt, no exclamation marks
- Every screen has a loading, empty and error state. Every error says what to do next

## 6. Build in this order

### Phase 1: Roles, data rights and the work week planner

**Roles**
- Extend `profiles.role`. Add `staff_assignments (staff_id, member_id)`.
- Add one database function that answers "can this person see this area for this member?" and use it in every staff policy.
- Coach-only Team screen: add staff, assign members, turn off access.

**Work week planner**
- `week_days (member_id, day, state)` with `free`, `busy` or `travel`.
- Give each exercise a workout number from 1 to 3.
- A pure, tested function places three workouts in the week. Prefer free days close to Monday, Thursday and Saturday. Travel days get a 15-minute hotel version. Busy days get a 10-minute version only if nothing else is left. Never move a finished workout or plan one in the past.
- Today shows today's workout, or "No workout today" with a button to do 10 minutes anyway.
- Energy 1 or 2 shows two sets each instead of three.

**Data rights**
- Download my data as one file.
- Ask for deletion. The coach confirms it, and a server function deletes the login and all linked data.

**Done when** marking Thursday busy moves its workout, finished workouts stay put, and an assistant cannot see an unassigned member.

### Phase 2: Chat, food journal and progress

**Coach chat** (Premium and above)
- Members can write back. The database sets the sender, never the browser.
- Unread messages appear on the coach's Today list. Pro members come first.

**Food journal** (Premium and above)
- Text entries only for now. No photos and no calorie counts.
- The AI drafts one easy improvement. The coach edits and approves it, then it shows under the meal.
- A plain-code check looks for signs of extreme dieting. A match skips AI and puts "Please check in personally" on the coach's list. The member sees a kind, normal screen.

**Progress**
- Keep a history of weights per exercise and show start and now.
- Workout days per week for the last 12 weeks.
- "Questions for my doctor": a simple list the member writes and can copy. No AI and no lab reports.

**Done when** a member can't fake a coach message, a nutritionist sees food but not pain, and no AI food comment appears without approval.

### Phase 3: AI assistants

Put shared model calls in one tested file. Each assistant has its own prompt, output format and tests with a fake AI service.

| Assistant | Input | Result |
|---|---|---|
| Weekly note (exists) | Weekly numbers | Draft for approval |
| Monthly report | Four weeks of numbers | Draft for approval |
| Food comment | One meal text | Draft for approval |
| Quiet member | None. Use a fixed template, no AI | Draft for approval |
| Heavier weight | None. Rule: all sets done in 4 sessions at this weight, no open pain, average energy 3 or more. Suggest the smallest step up | Draft for approval. Approval updates the exercise and sends the message |
| Lead brief | Goal and what stops them. No name or phone | Five private lines for the coach |
| Content helper | The coach's own pasted notes | Three post ideas to copy. Never invent results or testimonials |

- One Approve screen for every kind of draft: edit, approve and send, or reject.
- Record how much the coach changed each draft, so we can see which assistant is useful.
- Settings: days before a member counts as quiet, daily AI limit, and an off switch for each assistant.

**Done when** all assistants work in the demo with sample replies, and tests cover refusal, bad output, timeout and prompt injection.

### Phase 4: Videos, club and challenges

**Videos**
- Library with filters: under 15 minutes, home, office, travel. Each video has a minimum plan.
- Private recordings belong to one Pro member.
- Use Bunny Stream with short-lived signed links made on the server. Check its current documentation first. Support plain links in the demo.

**Club**
- Posts, cheers, and delete my post. The coach can hide a post.
- Show first names only. Never show plan, pain, energy or food.

**Challenges**
- Default: 12 workouts in 30 days. The coach sets the title, dates, goal and reward.
- Members choose to join. The board shows only people who joined, and only their workout count.
- Rewards: track earned and sent for the T-shirt, steel bottle, travel workout kit and 12-week journal.

**Done when** a Basic member can't open a Premium video by copying its link, and one member can't reach another's recording.

### Phase 5: Sessions, leads and payments

**Sessions**
- The coach opens slots: group, one-to-one or private call, with a capacity.
- Booking and cancelling happen inside one database transaction, so two people can't take the last place.
- The meeting link shows only to people who booked.
- Pro members can ask for the physiotherapist or nutritionist.

**Leads**
- Stages: webinar, call booked, form filled, joined, not now. Type: person or company.
- Next follow-up date, shown on the coach's Today list.

**Payments with Razorpay**
- The coach or manager creates a payment link from the server.
- A webhook with a checked signature records the payment. Repeated webhooks must not record it twice.
- Never store card or bank details. Allow manual entry for UPI or bank transfers.
- Remind the coach 14 days before a plan ends. The app never pauses anyone by itself.
- Check Razorpay's current documentation before writing this. Use test keys only.

**Done when** 20 bookings at the same time never exceed the capacity, and a wrong signature is refused.

### Phase 6: Corporate and final checks

**Corporate**
- Link members to a company and programme, with their agreement.
- Group report only: attendance, active members and average energy. Show nothing for fewer than 5 people, and prevent finding one person by comparing two reports.

**Final checks**
- Full browser test of both sides at 390 px and 1280 px
- Accessibility check with the keyboard and a screen reader name for every control
- Review every policy, function and grant, and list who can reach each table
- Update `app/SETUP.md` with every new account, secret, schedule and cost to check
- List everything you could not test without live accounts

### Phase 7: Website

You may build this phase earlier if I ask, because it doesn't depend on the others. Keep it as plain HTML, CSS and script, with the same look.

- **2-minute quiz:** five questions on goal, week, equipment, what stops them and time available. Plain rules suggest a starting point and a plan, with no AI. The answers open in WhatsApp for the visitor to send. Nothing is stored. If someone mentions a health condition, suggest talking to their doctor and a call, not a plan.
- **Planner:** use the same tested rules as the app, so the website and app never disagree.
- **Pages:** privacy, terms and refunds, with `[LAWYER TO CHECK]` marks where I must decide. They must be ready before Phase 5 payments go live.
- **Shop:** T-shirt, steel bottle, travel workout kit and 12-week journal only. Orders go through WhatsApp until I ask for online payment.
- **Client stories:** support a photo, name, job, before and now, and a short video. Show nothing that is missing.
- **Speed and search:** compressed images, a share image, a description for each page, and a sitemap.
- Connect Login to the app only when I give you the address.

**Done when** the page works at 360 px with no sideways scrolling, every button goes somewhere real, and `app/tests/website.test.mjs` covers the new parts.

## 7. Tests for every phase

- `npm test`: privacy tests for each table and role, plus the rules in plain code
- `npm run check` and `npm run build` pass with no warnings
- The demo supports the new feature, using the same migrations. Never add a shortcut in the demo that hides a privacy rule
- One browser test for the main path and one for the main thing that could go wrong
- When you find a bug, write the failing test first

## 8. Keep it simple

- Small files, clear names, no new library without asking me
- No feature that isn't in this file. Put ideas in a list at the end
- Prefer a database rule or plain code over AI whenever it can do the job

## 9. How to report back

After each phase, tell me in simple English:
1. What works now, and what to click to see it
2. What you tested, and the real results
3. What you could not test
4. Decisions you made for me
5. What I need to do, such as create an account

Now do section 1. Stop after the Phase 1 plan and wait for my yes.
