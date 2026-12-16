# Kairos

A personal planner for Android and the web.

## Features

- **Home:** a clock that shows what's on now and what's next
- **Plans:** daily, weekly, monthly and yearly views, with reminders
- **Study plans:** add a plan to a task and tick off its topics, or import one from a PDF or Word file
- **Journal:** notes, photos and moods for each day
- **Ideas:** content ideas with links, voice notes and scripts
- **Vision board:** photos for the day, week, month or year
- **Budget and wishlist:** track spending and save things to buy from a link

## Built with

Expo, React Native, TypeScript, Expo Router and Supabase.

## Setup

You need Node.js and a free [Supabase](https://supabase.com) project.

1. Install the packages:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill in your Supabase URL and publishable key.

3. In the Supabase SQL Editor, run these files from `supabase/` in order:

   1. `schema.sql`
   2. `vision.sql`
   3. `wishlist_budget.sql`
   4. `ideas.sql`
   5. `journal.sql`
   6. `study_plans.sql`
   7. `storage_usage.sql`

4. Deploy the two Edge Functions in `supabase/functions/`. `link-preview` reads shop links on the web, and `plan-extract` reads PDF and Word study plans. Keep "Verify JWT" on for both.

5. Start the app:

   ```bash
   npx expo start
   ```

   Press `w` to open it in the browser.

## Android build

```bash
npx eas-cli@latest build --profile preview --platform android
```

This makes an APK you can install on a phone. To build under your own Expo account, change `owner`, `projectId` and the updates URL in `app.json` first.

## Checks

```bash
npx tsc --noEmit
npx expo lint
```

## Project layout

```
src/app/         screens
src/components/  shared UI
src/lib/         dates, sync, reminders and other logic
src/store/       sign-in, tasks and vision board state
src/theme/       colours and fonts
supabase/        database tables and Edge Functions
```

## License

[MIT](LICENSE)
