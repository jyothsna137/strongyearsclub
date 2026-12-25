# App setup

The app lives in this `app/` folder and is published at **strongyearsclub.com/app/**. Run every command below from this folder.

## Try it now, with no accounts
Needs Node 22.22.3 or newer (or 24.15 or newer).

    npm install
    npm run demo

Open http://localhost:4300. Member: `asha@example.com`. Coach: `coach@example.com`. Every code is `123456`.
The demo uses the real database rules with sample people. Data disappears when you stop it.
To preview the website too, run `npm run site` in a second terminal and open http://localhost:4400. Its Login button opens the app demo.
**Never put the demo server on the internet.** Anyone can log in to it.

## Set up the real thing
1. **Repository.** This repo is public, so everyone can read the code. That is safe only while no secret key and no member data are ever committed. To hide the code, make the repo private, which needs a paid GitHub plan to keep Pages working.
2. **Supabase.** Create a project in the Mumbai region. In Authentication, turn **off** new user sign-ups.
3. **Database.** `npx supabase login`, then `npx supabase link --project-ref YOUR_REF`, then `npx supabase db push`.
4. **Login emails.** Supabase only emails your own team until you connect a mail sender. In Authentication > Emails > SMTP Settings, add one for `coachrajath@strongyearsclub.com`. Then edit the **Magic link or OTP** template so it shows the code:
   `<h2>Your Strong Years Club code</h2><p>{{ .Token }}</p><p>It works once and expires soon. We will never ask you for it.</p>`
5. **Coach account.** In Authentication > Users, add Rajath's email. Then run this in the SQL editor:
   `insert into public.profiles (id, name, role) select id, 'Rajath', 'coach' from auth.users where email = 'coachrajath@strongyearsclub.com';`
   At first login he scans a QR code with an authenticator app. Without that step, the database gives him no coach access. **Save the setup key somewhere safe** in case the phone is lost.
6. **Server functions.** Set secrets, then deploy:
   `npx supabase secrets set ANTHROPIC_API_KEY=... APP_ORIGIN=https://strongyearsclub.com`
   `npx supabase functions deploy weekly-drafts meal-drafts invite-member delete-member create-payment-link razorpay-webhook`
   Set a monthly spending limit in the AI account first. `AI_MODEL` is optional.
7. **Public settings.** Put the project address and the **publishable** key in `public/config.js`. Never a secret key.
8. **Publish.** In GitHub, Settings > Pages > Source, choose **GitHub Actions**. Check that the custom domain still says strongyearsclub.com. Each push to `main` then tests and publishes the website, and the app too once step 7 is done. No DNS change is needed.
9. **Weekly schedule.** Replace the two values in `supabase/schedule.sql` and run it in the SQL editor. Do not commit the edited file.
10. **Website button.** In the main `index.html`, set `MEMBER_APP="/app/"`.

## Before real members use it
- Log in as two test members and check that neither sees the other.
- Read the privacy notice and consent wording with a lawyer.
- Move Supabase to the paid plan. Free projects pause when unused and have no daily backups.
- `npm test` must pass.

## Weekly backup (Free plan only)
The Free plan keeps no backups. Until you move to Pro, run a backup on your Mac every week. Pro does this for you.
1. **Backup tool, once:** `brew install libpq`
2. **Database address, once.** In Supabase, click **Connect**, choose **Session pooler**, and copy the whole address, starting with `postgresql://`. Replace `[YOUR-PASSWORD]` with the database password. If the password has symbols such as `$ @ : / # ?`, first reset it to letters and numbers in **Database > Settings**. Then run `bash app/backup.sh --setup` and paste the full address, not only the password. It checks the address and keeps it in your Mac's Keychain, never in a file.
3. **Every Sunday:** `bash app/backup.sh` from the main folder. The first run creates an encrypted folder, `StrongYearsClub-backups.sparsebundle`, in your home folder. Choose its password and keep it in a password manager. Each run keeps the newest 8 backups.
4. **Once a month,** copy that `.sparsebundle` to a USB drive. It stays encrypted.

Backups hold members' private data. Never put one in this repo, a chat, an email or a shared drive. To restore, ask a developer: a restore replaces live data, so a person decides when.

## Photos and videos
Every photo and video gets the SYC icon in the bottom-right corner, in natural colour. One command does it. Results go to `StrongYearsClub-media/ready` in your home folder.
1. **Once:** `brew install ffmpeg webp`, Google Chrome installed, and `npm install` in this folder.
2. From the main folder:
   - **Photo:** `node app/media/media.mjs photo ~/Desktop/photo.jpg`. Resized for the web, with the icon.
   - **Every photo** comes in the SYC frame: black border, thin gold line, and a green band with the logo and strongyearsclub.com.
   - **Client photo:** `node app/media/media.mjs client ~/Desktop/client.jpg`. Adds a see-through SYC pattern across the whole photo so it can't be cropped out, and makes it at most 800 pixels wide. Only with the client's written agreement.
   - **Other people in a client photo:** first run `node app/media/media.mjs faces ~/Desktop/client.jpg`. It finds the faces on this Mac (nothing is uploaded) and makes `client-faces.png` with each face numbered. Then run `node app/media/media.mjs client ~/Desktop/client.jpg --blur 2,3` with the numbers of everyone who is not the client. A before-and-after photo shows the client twice, so leave both of those numbers out. Check the result: if a face was not found, crop that person out first. Delete the `-faces.png` preview afterwards.
   - **Exercise video:** `node app/media/media.mjs video ~/Desktop/squat.mov "Goblet squat" "3 sets of 10"`. Adds a 2-second opening card, the exercise name for the first 4 seconds, the icon throughout and a 2-second closing card. It also makes a cover image for YouTube.
   - **Client story card:** `node app/media/media.mjs story ~/Desktop/face.jpg "Their exact words" "First name" "Job" "Plan"`. Only with the client's written agreement to use their words, photo and the SYC logo. Never edit their words.
3. **Filming:** the same plain dark wall each time, the SYC T-shirt, landscape, whole body in frame, phone at hip height, light from the front.

Keep originals and client photos in your home folder, never in this repo.

**Exercise videos in the app.** Make the video with the `video` command above, then in the app as coach open **Videos**, give it a title, choose who can watch (every member, Premium and Pro, or Pro only) and upload the MP4 (up to 200 MB). Then in **Members**, pick the video when you add an exercise. Members see a **Watch how** button on that exercise; the link works for one hour, and only for members whose plan includes the video. The Supabase Free plan has limited file storage (about 1 GB when this was written), so keep videos short and check usage under Storage in Supabase.

## What is where
| Folder | What |
|---|---|
| `supabase/migrations` | Tables and privacy rules |
| `supabase/functions` | AI agent and add-member, on the server |
| `src/app` | App screens |
| `tests` | Privacy and agent tests |
| `demo` | Local demo only |

## Payments with Razorpay (test mode first)

1. In the Razorpay Dashboard, switch to **Test mode** and create API keys. Test keys start with `rzp_test_`.
2. Save them as Supabase secrets, never in this repo:
   `npx supabase secrets set RAZORPAY_KEY_ID=rzp_test_... RAZORPAY_KEY_SECRET=...`
3. In Razorpay, add a webhook: URL `https://YOUR_REF.supabase.co/functions/v1/razorpay-webhook`, events `payment_link.paid`, `payment_link.cancelled` and `payment_link.expired`, and a long random secret. Save that secret too:
   `npx supabase secrets set RAZORPAY_WEBHOOK_SECRET=...`
4. Deploy the functions (the deploy command above includes them).
5. As coach, open a member, fill in **Payments** and press **Create payment link**. Razorpay emails it to the member; you can also share it. Pay it with Razorpay's test card or UPI details, and the payment shows as **Paid** within a minute.
6. UPI, bank or cash paid outside Razorpay: fill in the same form and press **Record as paid**.

The app stores no card or bank details. Each payment says the date it covers until. Your Today list shows plans that end within 14 days; the app never pauses anyone by itself.

**Going live:** first publish the privacy, terms and refund pages (Phase 7 in BUILD_PROMPT.md). Then make live keys, set them the same way, add the webhook again in Live mode with a new secret, and set `npx supabase secrets set RAZORPAY_ALLOW_LIVE=yes`. Without that last setting the app refuses live keys.

## Food journal

Premium and Pro members log meals in a few words under **Food**: text only, no photos and no numbers.
- **Food tips:** for members who allow AI, a tip is drafted every evening (the `meal-drafts` part of `supabase/schedule.sql`) or when you press **Write food tips now** in Notes. Nothing shows until you approve it; then it appears under that meal. You can also write your own note under any meal from the member's page.
- **Check in personally:** a plain check, not AI, looks for warning words (laxatives, purging, diet pills, "hate my body" and similar) and for skipped meals on 3 days in a week. Fasting on its own is not counted. A match puts "Please check in personally" on your Today list and stops AI tips for that member until you press **I've checked in**. The member sees a normal screen. The words are in `private.food_signal` in `supabase/migrations/20270108000000_food_journal.sql`: read them, and tell your developer what to add or remove (a new migration changes them).
