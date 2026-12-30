/**
 * Seed / refresh script for GitHub Galaxy's static catalog (src/data/repos.json).
 *
 * Fetches high-star real public GitHub repositories across all 32 categories using
 * the GitHub Search API. Set GITHUB_TOKEN in your environment to avoid rate limits:
 *
 *   GITHUB_TOKEN=ghp_xxx npm run seed:repos
 *
 * Without a token, the script waits gently between requests to stay under 10 searches/min.
 */
import fs from 'node:fs';
import path from 'node:path';

const CLUSTER_TOPICS = [
  ['ai-llms', 'llm'],
  ['ai-agents', 'ai-agents'],
  ['ml-deep-learning', 'deep-learning'],
  ['data-science', 'data-science'],
  ['web-frontend', 'react'],
  ['backend-apis', 'api'],
  ['fullstack', 'nextjs'],
  ['mobile-apps', 'flutter'],
  ['game-dev-3d', 'game-engine'],
  ['cybersecurity', 'cybersecurity'],
  ['devops-cloud', 'devops'],
  ['containers-k8s', 'kubernetes'],
  ['databases', 'database'],
  ['systems-os', 'operating-system'],
  ['languages-compilers', 'compiler'],
  ['devtools-cli', 'cli'],
  ['testing-qa', 'testing'],
  ['debugging-perf', 'observability'],
  ['libraries-sdks', 'sdk'],
  ['design-systems-css', 'tailwindcss'],
  ['browser-extensions', 'browser-extension'],
  ['scraping-bots', 'web-scraping'],
  ['blockchain-web3', 'blockchain'],
  ['hardware-iot', 'iot'],
  ['media-processing', 'video'],
  ['networking', 'networking'],
  ['self-hosted', 'self-hosted'],
  ['productivity', 'productivity'],
  ['finance-quant', 'quant'],
  ['science-bio', 'bioinformatics'],
  ['docs-awesome', 'awesome'],
  ['ecommerce-saas', 'saas'],
];

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
const PER_CLUSTER = Number(process.env.PER_CLUSTER || 50);
const OUT_FILE = path.resolve('src/data/repos.json');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchTopic(clusterId, topic) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(`topic:${topic} stars:>200`)}&sort=stars&order=desc&per_page=${PER_CLUSTER}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'github-galaxy-seeder',
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    console.warn(`[warn] ${clusterId} (topic:${topic}) -> HTTP ${res.status}`);
    return [];
  }
  const json = await res.json();
  return (json.items || []).map((raw) => ({
    full_name: raw.full_name,
    description: (raw.description || 'Public GitHub repository.').trim(),
    stargazers_count: raw.stargazers_count || 0,
    forks_count: raw.forks_count || 0,
    language: raw.language || null,
    topics: Array.isArray(raw.topics) ? raw.topics.slice(0, 8) : [topic],
    created_at: raw.created_at,
    pushed_at: raw.pushed_at,
    html_url: raw.html_url,
    cluster: clusterId,
  }));
}

async function main() {
  const existing = fs.existsSync(OUT_FILE)
    ? JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'))
    : [];

  const byName = new Map();
  for (const r of existing) byName.set(r.full_name.toLowerCase(), r);

  console.log(`Starting from ${byName.size} existing repos. Fetching ${PER_CLUSTER}/cluster...`);

  for (let i = 0; i < CLUSTER_TOPICS.length; i++) {
    const [clusterId, topic] = CLUSTER_TOPICS[i];
    const items = await fetchTopic(clusterId, topic);
    let added = 0;
    for (const item of items) {
      const k = item.full_name.toLowerCase();
      if (!byName.has(k)) {
        byName.set(k, item);
        added++;
      }
    }
    console.log(`[${i + 1}/${CLUSTER_TOPICS.length}] ${clusterId}: fetched ${items.length}, added ${added} new`);
    // Stay friendly to GitHub rate limits
    await delay(TOKEN ? 350 : 6500);
  }

  const output = Array.from(byName.values());
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(output, null, 2));
  console.log(`Saved ${output.length} total unique repositories to ${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
