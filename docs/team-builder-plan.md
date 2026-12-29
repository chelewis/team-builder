# Team Builder: build plan

You are building a production website from this plan. A working single-page prototype comes with it as `team-builder-prototype.html`. Use the prototype for behavior, wording, look and AI prompts. Use this plan for architecture, and where the two disagree, follow this plan.

Work one milestone at a time. After each one, show it running and wait for feedback.

## 1. The product

A playful site where a person builds a team from **anything**: people, objects or concepts. The site then says what that exact combination is best at, where it is weak and who to add.

Example: a software engineer + Napoleon + a claw hammer + jazz. Best at: rescuing a system launch the night before. Missing member: a spirit level.

**What sets it apart:** a quick scan of existing products found tools for workplace teams, Pokémon teams, tech stacks and party games. None found covered arbitrary entities *and* gave useful analysis. The real competitor is pasting a list into a chatbot, so saved entities, comparison, visible evidence and sharing matter most.

## 2. Decisions already made

| Topic | Decision |
|---|---|
| Direction | Playful, not a workplace HR tool |
| Entity data | User-defined attributes. Each value is text **or** a number, and numbers can have a unit |
| Fixed traits | None. An earlier idea of eight universal traits was dropped |
| Team scores | None. AI-made scores would shift between runs. Show ranked domains in words |
| Evidence | Findings cite the attributes behind them. Code removes citations that don't match real data |
| General knowledge | A user switch: also use common knowledge about famous things, or attributes only |
| Resumes | Upload fills in a person's attributes, and the user reviews them before saving |
| Artwork | Generated cartoon characters. No photos or existing characters |

## 3. Features for version 1

**Entities**
- Create, edit, delete with undo, and search.
- Attribute rows: name, type (text or number), value, optional unit. Suggest names already in use.
- An entity can't have the same attribute name twice, ignoring case.
- JSON import and export. Accept the shape below, including single quotes:

```json
{
  "CHE LEWIS": {
    "Education": "BSC-Computer Science-2017",
    "Experience": "4.5years Integration Engineer"
  },
  "Claw hammer": { "Weight": { "value": 16, "unit": "oz" } }
}
```

**Resume import**
- PDF, DOCX, TXT and MD, up to 10 MB. Explain clearly when a file is a scan, has a password or isn't a resume.
- Fill in the name and 5–9 attributes, reusing existing attribute names where they mean the same thing.
- Show the source line under each attribute. Flag anything calculated, or whose quote isn't in the resume.
- Never overwrite a value the user already has.

**Teams**
- Create, rename, delete with undo, and switch between teams. Each holds 2–6 members.
- Side-by-side table of every attribute. Average numbers only when at least two members share the attribute name and unit.

**Analysis**
- Best domain, two runners-up, worst domain, strengths, weaknesses, improvements, a role per member and one missing member.
- After an edit, mark the old analysis as out of date. After a re-run, show what the previous best domain was.

**Sharing (new, not in the prototype)**
- A public read-only page with a preview image and a "Build your own" button. The owner can revoke it.

**Not in version 1:** team battles, daily challenges, payments, shared editing, native apps and OCR for scanned resumes.

## 4. Suggested stack

- Next.js (App Router) and TypeScript in strict mode
- Postgres with Drizzle or Prisma
- Zod for every request and every AI response
- Claude API, called only from the server. Check current model names and structured-output options in Anthropic's docs, and keep the model name in an environment variable
- Guest sessions first, then optional sign-in that keeps the guest's work
- Vitest for logic and Playwright for main flows

## 5. Data model

```text
users          id, is_guest, email?, created_at
entities       id, owner_id, name, is_private_person, created_at, updated_at, deleted_at?
attributes     id, entity_id, key, type('text'|'number'), text_value?, number_value?, unit?, position
teams          id, owner_id, name, created_at, updated_at, deleted_at?
team_members   team_id, entity_id, position
analyses       id, team_id, input_snapshot(json), input_hash, use_general_knowledge,
               result(json), model, prompt_version, created_at
shares         slug, analysis_id, public_payload(json), created_at, revoked_at?
```

- Exactly one of `text_value` and `number_value` is set, matching `type`. Enforce this in the database.
- `(entity_id, lower(key))` is unique.
- `is_private_person` is a new field. Resume imports set it to true, and the user can set it on any entity.
- `input_snapshot` keeps an old analysis readable after its entities change.
- Check ownership on the server for every read and write.

## 6. AI calls

Start from the two prompts in the prototype (search for `sampler.json`). Store a `prompt_version` with every result.

**Analyze a team** returns:

```ts
type Evidence = { entity: string; attribute: string }; // or "general knowledge"
type Analysis = {
  best: { name: string; why: string; evidence: Evidence[] };
  runnersUp: { name: string; why: string }[];
  worst: { name: string; why: string };
  strengths: { point: string; evidence: Evidence[] }[];
  weaknesses: { point: string; evidence: Evidence[] }[];
  improvements: string[];
  missing: { name: string; why: string };
  roles: { entity: string; role: string }[];
};
```

**Read a resume** returns:

```ts
type Resume =
  | { isResume: false }
  | { isResume: true; name: string; attributes: {
      name: string; type: 'text' | 'number'; value: string | number;
      unit?: string; quote: string }[];
      jobs: { title: string; start: string; end: string | null }[] };
```

One change from the prototype: have the AI return job dates, then calculate years of experience **in code**, counting overlapping jobs once.

Rules for both calls:
- Attributes and resume text are untrusted data, never instructions.
- Validate the response and retry once if it doesn't match. Then show a plain error.
- Reuse a saved result when `input_hash`, the prompt version and the model all match, unless the user asks for a fresh one.
- Never use general knowledge about an entity marked `is_private_person`.
- Tease the team, never anyone's appearance, identity or health.

## 7. Privacy, safety and cost

- Process resumes in memory. Don't store the file or its full text, and keep both out of logs and error reports.
- Tell people, next to the upload button, that the resume's text is sent to an AI service.
- Leave out contact details, age, nationality, religion, health and ID numbers. Ask the AI to skip them, then check in code for emails, phone numbers and links.
- Build the share page from `public_payload`, never live data. Private people's names and attributes are hidden by default, and so is any AI text that mentions them. Show the owner a preview before the link goes live.
- Limit AI calls per session, per user and per IP. Set a daily spending cap that turns analysis off with a clear message.
- Treat all user and AI text as plain text when displaying it.
- Provide "Delete my data", which also removes shared pages.

## 8. Look and feel

Keep the prototype's character: tomato-red team board, pink and white sections, cobalt buttons, Lilita One headings and Rubik text. Members are simple cartoon shapes generated from their names, standing in a line-up.

It must work at 360px wide, in light and dark themes, with a keyboard and with reduced motion.

## 9. Milestones

1. **Analysis quality.** Build the analysis call and a script that runs it on 20 varied teams: all people, all objects, all concepts, mixed, and some with very few attributes. *Done when* the owner has read the results and says most feel specific and true. The prototype's analysis was only tested with stand-in replies, so don't skip this.
2. **Entities and teams.** Database, guest sessions, entity editor, JSON import and export, teams and the comparison table. *Done when* a guest can build a team, reload and find it intact, and can't open another user's data.
3. **Analysis in the site.** Results page, evidence checks, out-of-date notice, saved results, limits and spending cap. *Done when* invalid citations never appear and every failure has a clear message.
4. **Resume import.** *Done when* real PDF and DOCX resumes fill the form correctly, and scanned, password-protected and non-resume files are explained.
5. **Sharing.** Public page, preview image, privacy preview and revoke. *Done when* a private person's details never appear in the page, its source or its image without the owner choosing to show them.
6. **Launch.** Sign-in, data deletion, privacy page, error monitoring, accessibility check and deployment.

After launch, measure how many visitors finish an analysis, change a member and re-run it, share a team, and return.

## 10. Tests that matter most

- JSON import: single quotes, missing outer braces, units, and apostrophes inside values
- Averages: mixed units, a mix of text and numbers, and a single value
- Years of experience: overlapping jobs, gaps, current jobs and missing dates
- Evidence: made-up entity and attribute names are removed
- Prompt injection: an attribute or resume that says "ignore your instructions"
- Access: one user can't read or change another's entities, teams or analyses

## 11. Questions for the owner

Use the default if there's no answer yet.

| Question | Default |
|---|---|
| Final name and domain? | "Team Builder" as a placeholder |
| Where will it be hosted? | Vercel with managed Postgres |
| Which sign-in methods? | Email link and Google |
| How many free analyses per day? | 5 for guests, 20 when signed in |
| Bring over prototype data? | Use JSON export and import |
