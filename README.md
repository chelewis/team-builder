# Team Builder

Build a team from people, objects or concepts, and find out what that exact combination is best at.

The full plan is in [docs/team-builder-plan.md](docs/team-builder-plan.md), and the prototype it starts from is in [docs/team-builder-prototype.html](docs/team-builder-prototype.html).

The site uses the OpenAI API. This replaces the Claude API named in the plan.

## Status

- [x] 1. Analysis quality: results approved by the owner
- [x] 2. Entities and teams
- [x] 3. Analysis in the site
- [x] 4. Resume import (still to be tried with more real resumes)
- [x] 5. Sharing
- [ ] 6. Launch

## Run the site

You need Node 22 and Docker (or any Postgres 16).

```bash
npm install
cp .env.example .env
docker compose up -d
npm run db:migrate
npm run dev
```

Then open http://localhost:3000. To analyze teams, put your OpenAI key after `OPENAI_API_KEY=` in `.env` and restart.

### Context

A team can have an optional context, such as "Planning a wedding on a tiny budget". The whole analysis is then about how the team would do there. Leave it empty to find out what the team is best at in general.

### Resume import

PDF, Word (.docx), text and Markdown files up to 10 MB. The file is read in the browser and never uploaded. Its text, with email addresses, phone numbers and links removed, goes to the AI service once and isn't saved. Imports have their own daily limit (5 per guest) and count towards the spending cap.

### Sharing

**Share this analysis** makes a read-only page at `/s/…` with a preview image. The owner sees it first, and can turn the link off.

- Private people start hidden: no name, no attributes, and no AI text that names them, cites them or repeats a distinctive word from their attributes. The AI could still describe someone another way, so read the preview.
- The page is a copy made when the link is created. Later edits don't change it; turn the link off and make a new one.
- Deleting the team takes its pages down.
- Set `SITE_URL` in production, so link previews point to the right address. Apps that already fetched a preview may keep their own copy after a link is turned off.

### Limits and cost

Each analysis is a paid API call. The defaults are 5 a day per guest, 20 per IP address, and a US$5 daily spending cap for the whole site; change them in `.env`. Days are UTC.

- The cap is worked out from `PRICE_INPUT_PER_MTOK` and `PRICE_OUTPUT_PER_MTOK`. Check them against OpenAI's current price, and set a budget in your OpenAI account too.
- The IP limit trusts the `x-real-ip` / `x-forwarded-for` header, so host the app behind a proxy that sets it, as Vercel does.
- Production needs `IP_HASH_SECRET`, or analysis stays off.

## Run the analysis report

On GitHub: add your OpenAI API key as a repository secret named `OPENAI_API_KEY` (Settings, Secrets and variables, Actions). Then open Actions, choose **Analysis quality report** and press **Run workflow**. The report appears on the run's summary page.

Or on your own computer:

```bash
npm install
cp .env.example .env   # then add your API key
npm run eval
```

This runs 23 teams and writes `eval/results/report.md`. Read it and mark whether each result feels specific and true.

## Tests

```bash
npm test
npm run typecheck
```

The database tests run when `TEST_DATABASE_URL` names a database that may be wiped. For the browser tests:

```bash
npm run build
npm run db:migrate
npx playwright install chromium
npm run e2e
```
