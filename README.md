# Team Builder

Build a team from people, objects or concepts, and find out what that exact combination is best at.

The full plan is in [docs/team-builder-plan.md](docs/team-builder-plan.md), and the prototype it starts from is in [docs/team-builder-prototype.html](docs/team-builder-prototype.html).

The site uses the OpenAI API. This replaces the Claude API named in the plan.

## Status

- [ ] 1. Analysis quality: code and tests done, **waiting for a real run and the owner's read-through**
- [ ] 2. Entities and teams
- [ ] 3. Analysis in the site
- [ ] 4. Resume import
- [ ] 5. Sharing
- [ ] 6. Launch

## Run the analysis report

On GitHub: add your OpenAI API key as a repository secret named `OPENAI_API_KEY` (Settings, Secrets and variables, Actions). Then open Actions, choose **Analysis quality report** and press **Run workflow**. The report appears on the run's summary page.

Or on your own computer:

```bash
npm install
cp .env.example .env   # then add your API key
npm run eval
```

This runs 20 teams and writes `eval/results/report.md`. Read it and mark whether each result feels specific and true.

```bash
npm test
npm run typecheck
```
