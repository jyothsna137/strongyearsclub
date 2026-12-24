# Rules for coding agents

Two parts: the root `index.html` with `photos/` and `brand/` is the public site (one plain HTML file, no build). `app/` is the member app: Angular 22 (standalone, signals) + Supabase. Small, readable code. One feature per branch.

## Never break these
1. Every new table: row-level security on, explicit grants, and a test in `app/tests/privacy.test.mjs` proving that another member, a visitor and a coach without the second step cannot read or write it.
2. AI output goes to `ai_drafts`. Only `review_draft` turns it into a message. No agent writes to `messages`, `plan_items` or `profiles`.
3. Agents get numbers through `week_facts`-style functions: no name, email, notes or pain details. Respect `ai_consent`.
4. Safety is plain code, not AI: the warning message, the 112 text and the urgent flag.
5. No secret or AI key in `src/` or `public/`. No real member data in tests, prompts or issues.
6. Never edit a migration that has been pushed. Add a new one.
7. Do not deploy, push to production or run SQL on the live project. A person does that.

## Website rules
- **The whole repo is public.** No keys, member data or private notes anywhere, including commit messages.
- The root `index.html` is the only copy. Never create a second one.
- Publish a client story only when I confirm the person agreed in writing. Never write, improve or invent a testimonial, result or credential.
- Do not list a plan feature until it works. Keep `CNAME`. Pushing to `main` publishes the site, so work on a branch. A person merges.
- `app/tests/website.test.mjs` must pass.

## Words on screen
Say "your coach", not a name. No ages, no calorie targets, no guilt. Every error says what to do next.

## Before you finish
In `app/`: `npm test && npm run build && npm run check`. Then list what you could not test.

## Next features, in order
1. Work week planner: member marks free, busy or travel; plain rules move three workouts. The logic is in the clickable sample.
2. Quiet-member drafts (`kind = 'quiet'`), from a fixed template first.
3. Member asks for a data copy or deletion inside the app.
4. Private videos with signed links.
5. Session booking.
6. Payments (Razorpay), with webhook signature checks.
7. Food journal, only after a review of photo privacy and extreme-dieting safeguards.
