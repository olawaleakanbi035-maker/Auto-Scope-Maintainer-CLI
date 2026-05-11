import { octokit } from './github';

interface RepoRef { owner: string; repo: string }

export async function suggestPoints(ref: RepoRef, issueNumber: number): Promise<number> {
  const { data: issue } = await octokit.issues.get({ ...ref, issue_number: issueNumber });

  let points = 10; // base

  const labels = issue.labels.map(l => (typeof l === 'string' ? l : l.name ?? ''));
  if (labels.includes('bug')) points += 20;
  if (labels.includes('enhancement')) points += 10;
  if (issue.comments > 5) points += 15; // complexity indicator

  // File-change history heuristic via linked PRs
  const { data: timeline } = await octokit.issues.listEventsForTimeline({
    ...ref,
    issue_number: issueNumber,
    per_page: 100,
  });
  const linkedPRs = timeline.filter(e => e.event === 'cross-referenced').length;
  if (linkedPRs > 0) points += linkedPRs * 5;

  return points;
}
