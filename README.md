# Auto-Scope Maintainer CLI

> Automate the process of preparing a GitHub repository for a Wave — intelligently.

Auto-Scope is a command-line tool built for open-source maintainers who need to triage issue backlogs before a funding Wave. Instead of manually estimating effort for dozens of issues, Auto-Scope queries the GitHub API, analyses each issue's signals (labels, comment volume, linked pull requests), and outputs a suggested point value that reflects the true complexity and reward-worthiness of the work.

The goal is simple: **keep the reward-to-effort ratio fair for contributors**, so that high-effort issues are appropriately rewarded and low-effort issues aren't over-valued.

---

## Why Auto-Scope?

When preparing a Wave, maintainers face a recurring problem:

- Dozens of open issues with no point estimates
- Inconsistent labelling across the backlog
- No easy way to spot which issues have hidden complexity (long discussion threads, multiple linked PRs, large diffs)

Auto-Scope solves this by automating the signal-gathering and applying a deterministic, auditable scoring algorithm. Every point suggestion is explainable — you can trace exactly which signals contributed to the score.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   CLI Layer (index.ts)               │
│         Commander.js — suggest | triage commands     │
└───────────────────┬─────────────────────────────────┘
                    │
        ┌───────────▼───────────┐
        │   Point Engine        │
        │   (engine.ts)         │
        │                       │
        │  Fetches issue data   │
        │  Applies weight rules │
        │  Returns point score  │
        └───────────┬───────────┘
                    │
        ┌───────────▼───────────┐
        │   GitHub Client       │
        │   (github.ts)         │
        │                       │
        │  Octokit REST wrapper │
        │  Auth via GITHUB_TOKEN│
        └───────────────────────┘
```

**Runtime:** Node.js 20+ / TypeScript 5  
**GitHub Integration:** `@octokit/rest` — GitHub REST API v3  
**CLI Framework:** `commander` — argument parsing and subcommands  
**Config:** `dotenv` — loads `GITHUB_TOKEN` from `.env`

### File Structure

```
src/
├── index.ts      # CLI entry point — registers commands, handles I/O
├── engine.ts     # Core scoring logic — fetches issue data, computes points
└── github.ts     # Octokit instance + repo string parser
```

---

## Point Algorithm

Auto-Scope scores each issue by accumulating weights across multiple signals:

| Signal | Weight | Rationale |
|---|---|---|
| Base score | +10 | Every issue has baseline effort |
| Label: `bug` | +20 | Bugs require investigation and regression testing |
| Label: `enhancement` | +10 | New features carry design and implementation overhead |
| Comments > 5 | +15 | High comment count signals contested or complex scope |
| Each linked PR | +5 | Prior or ongoing PRs indicate non-trivial implementation |

**Example:** An issue labelled `bug`, with 8 comments and 2 linked PRs scores:

```
10 (base) + 20 (bug) + 15 (comments > 5) + 10 (2 linked PRs) = 55 points
```

The algorithm is intentionally transparent. Maintainers can audit any score by looking at the issue's labels, comment count, and timeline.

---

## Code Walkthrough

### GitHub Client (`src/github.ts`)

Initialises a single authenticated Octokit instance shared across the app, and provides a helper to parse `owner/repo` strings.

```typescript
import { Octokit } from '@octokit/rest';

export const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

export function parseRepo(repoArg: string): { owner: string; repo: string } {
  const [owner, repo] = repoArg.split('/');
  if (!owner || !repo) throw new Error('Repo must be in owner/repo format');
  return { owner, repo };
}
```

---

### Point Engine (`src/engine.ts`)

The core scoring function. It fetches the issue, reads its labels and comment count, then queries the issue timeline to count cross-referenced (linked) pull requests.

```typescript
import { octokit } from './github';

interface RepoRef { owner: string; repo: string }

export async function suggestPoints(ref: RepoRef, issueNumber: number): Promise<number> {
  const { data: issue } = await octokit.issues.get({ ...ref, issue_number: issueNumber });

  let points = 10; // base

  const labels = issue.labels.map(l => (typeof l === 'string' ? l : l.name ?? ''));
  if (labels.includes('bug'))         points += 20;
  if (labels.includes('enhancement')) points += 10;
  if (issue.comments > 5)             points += 15;

  // Count linked PRs via timeline cross-reference events
  const { data: timeline } = await octokit.issues.listEventsForTimeline({
    ...ref,
    issue_number: issueNumber,
    per_page: 100,
  });
  const linkedPRs = timeline.filter(e => e.event === 'cross-referenced').length;
  points += linkedPRs * 5;

  return points;
}
```

---

### CLI Entry (`src/index.ts`)

Registers two commands — `suggest` for a single issue and `triage` for bulk processing — using Commander.js.

```typescript
#!/usr/bin/env node
import 'dotenv/config';
import { Command } from 'commander';
import { parseRepo } from './github';
import { suggestPoints } from './engine';

const program = new Command();

program
  .name('auto-scope')
  .description('Suggest point values for GitHub issues to balance Wave rewards')
  .version('1.0.0');

// Single issue
program
  .command('suggest <repo> <issue>')
  .description('Suggest points for a single issue')
  .action(async (repoArg: string, issueArg: string) => {
    const ref = parseRepo(repoArg);
    const points = await suggestPoints(ref, parseInt(issueArg, 10));
    console.log(`Suggested Points for Issue #${issueArg}: ${points}`);
  });

// Bulk triage
program
  .command('triage <repo>')
  .description('Triage all open issues and suggest points')
  .option('-l, --limit <n>', 'Max issues to process', '20')
  .action(async (repoArg: string, opts: { limit: string }) => {
    const { octokit } = await import('./github');
    const ref = parseRepo(repoArg);
    const { data: issues } = await octokit.issues.listForRepo({
      ...ref,
      state: 'open',
      per_page: parseInt(opts.limit, 10),
    });
    for (const issue of issues) {
      const points = await suggestPoints(ref, issue.number);
      console.log(`#${issue.number} [${points}pts] ${issue.title}`);
    }
  });

program.parseAsync(process.argv).catch(err => {
  console.error(err.message);
  process.exit(1);
});
```

---

## Setup

**1. Install dependencies**
```bash
npm install
```

**2. Configure your GitHub token**
```bash
cp .env.example .env
```
Open `.env` and set your token:
```
GITHUB_TOKEN=ghp_yourPersonalAccessTokenHere
```
The token needs `repo` scope to read issues and timelines from private repositories. For public repos, a token with no extra scopes is sufficient.

**3. Build**
```bash
npm run build
```

**4. (Optional) Link globally**
```bash
npm link
```
After linking, the `auto-scope` command is available anywhere in your terminal.

---

## Usage

### Suggest points for a single issue

```bash
auto-scope suggest owner/repo 42
```

Output:
```
Suggested Points for Issue #42: 45
```

### Triage all open issues

```bash
auto-scope triage owner/repo --limit 30
```

Output:
```
#101 [10pts] Update contributing guide
#98  [45pts] Fix race condition in auth middleware
#95  [30pts] Add dark mode support
#91  [55pts] Memory leak in WebSocket handler
```

### Run without building (development)

```bash
npm run dev -- suggest owner/repo 42
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GITHUB_TOKEN` | Yes | Personal access token with `repo` scope |

---

## Extending the Algorithm

The scoring weights live entirely in `src/engine.ts`. To add a new signal — for example, penalising stale issues or boosting issues with failing CI — add a condition inside `suggestPoints`:

```typescript
// Example: boost issues open for more than 90 days
const createdAt = new Date(issue.created_at);
const ageInDays = (Date.now() - createdAt.getTime()) / 86_400_000;
if (ageInDays > 90) points += 10;
```

No changes to the CLI layer are needed — the engine is the only place scoring logic lives.

---

## License

MIT
