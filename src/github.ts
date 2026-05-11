import { Octokit } from '@octokit/rest';

export const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

export function parseRepo(repoArg: string): { owner: string; repo: string } {
  const [owner, repo] = repoArg.split('/');
  if (!owner || !repo) throw new Error('Repo must be in owner/repo format');
  return { owner, repo };
}
