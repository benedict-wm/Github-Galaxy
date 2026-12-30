import { CLUSTERS } from '../data/clusters';
import type { ClusterId, RepoItem } from '../types/galaxy';

const AI_SKILLS_PRIORITY_SLUGS = [
  'agent-skills',
  'ai-skills',
  'skill-md',
  'agents-md',
  'claude-skills',
  'claude-code-skills',
  'claude-md',
  'anthropic-skills',
  'codex-skills',
  'gemini-skills',
  'cursor-rules',
  'cursorrules',
  'cursor-skills',
  'copilot-instructions',
  'copilot-skills',
  'windsurfrules',
  'awesome-claude-code',
  'antigravity-skills',
];

export function classifyRepoCluster(
  repo: Pick<RepoItem, 'full_name' | 'description' | 'topics' | 'language'>
): ClusterId {
  const topics = (repo.topics ?? []).map((t) => t.toLowerCase());
  const text = `${repo.full_name} ${repo.description ?? ''} ${topics.join(' ')} ${repo.language ?? ''}`.toLowerCase();

  // Priority routing: explicit skill/rules/instruction packs across all AI coding tools
  for (const slug of AI_SKILLS_PRIORITY_SLUGS) {
    if (topics.includes(slug) || text.includes(slug)) {
      return 'ai-skills';
    }
  }

  let bestId: ClusterId = 'libraries-sdks';
  let bestScore = 0;

  for (const cluster of CLUSTERS) {
    let score = 0;
    if (topics.includes(cluster.primaryTopic.toLowerCase())) {
      score += 5;
    }
    for (const kw of cluster.keywords) {
      if (topics.includes(kw)) {
        score += 4;
      } else if (topics.some((t) => t.includes(kw))) {
        score += 2.2;
      }
      if (kw.length >= 3 && text.includes(kw)) {
        score += 1.3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = cluster.id;
    }
  }

  return bestId;
}
