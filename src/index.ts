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

program
  .command('suggest <repo> <issue>')
  .description('Suggest points for a single issue (repo: owner/repo)')
  .action(async (repoArg: string, issueArg: string) => {
    const ref = parseRepo(repoArg);
    const issueNumber = parseInt(issueArg, 10);
    if (isNaN(issueNumber)) {
      console.error('Issue must be a number');
      process.exit(1);
    }
    const points = await suggestPoints(ref, issueNumber);
    console.log(`Suggested Points for Issue #${issueNumber}: ${points}`);
  });

program
  .command('triage <repo>')
  .description('Triage all open issues in a repo and suggest points')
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
