/**
 * Resumable 50,000-repo fetcher & 2-tier static exporter for GitHub Galaxy.
 * Uses only Node's built-in `fetch` and `fs/promises` (zero extra packages).
 *
 * Outputs (2-tier fast loading):
 *   public/data/stars-compact.json       -> [[id, clusterIndex, stars, fullName], ...]
 *   public/data/topics/<cluster-id>.json -> compact repo details split per topic (48 files)
 *   public/data/meta.json                -> per-topic counts, totalUnique, updatedAt
 *   scripts/.fetch-state-50k.json        -> resumable checkpoint (stop/resume anytime with Ctrl+C)
 *
 * Usage:
 *   $env:GITHUB_TOKEN="ghp_xxx"; node scripts/fetch-top-repos.mjs
 *   $env:GITHUB_TOKEN="ghp_xxx"; node scripts/fetch-top-repos.mjs --topic ai-skills
 *   node scripts/fetch-top-repos.mjs --export-tiers     # Rebuild 2-tier files from existing data
 *   node scripts/fetch-top-repos.mjs --reset            # Clear resume state & start fresh
 */
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const CATEGORY_TOPICS = [
  { id: 'ai-llms', name: 'AI & LLMs', topics: ['llm', 'artificial-intelligence'] },
  { id: 'ai-agents', name: 'AI Agents & Automation', topics: ['ai-agent', 'automation'] },
  { id: 'ml-deep-learning', name: 'Machine Learning', topics: ['machine-learning', 'deep-learning'] },
  { id: 'data-science', name: 'Data Science & Analytics', topics: ['data-science', 'analytics'] },
  { id: 'web-frontend', name: 'Web Frontend & UI', topics: ['react', 'frontend'] },
  { id: 'backend-apis', name: 'Backend & APIs', topics: ['backend', 'api'] },
  { id: 'fullstack', name: 'Full-Stack Frameworks', topics: ['fullstack', 'nextjs'] },
  { id: 'mobile-apps', name: 'Mobile Apps', topics: ['android', 'ios', 'flutter'] },
  { id: 'game-dev-3d', name: 'Game Dev & 3D', topics: ['gamedev', 'threejs'] },
  { id: 'cybersecurity', name: 'Cybersecurity & Hacking', topics: ['cybersecurity', 'security'] },
  { id: 'devops-cloud', name: 'DevOps & Cloud', topics: ['devops', 'cloud'] },
  { id: 'containers-k8s', name: 'Containers & Kubernetes', topics: ['kubernetes', 'docker'] },
  { id: 'databases', name: 'Databases & Storage', topics: ['database', 'sql'] },
  { id: 'systems-os', name: 'Systems & OS', topics: ['operating-system', 'linux'] },
  { id: 'languages-compilers', name: 'Languages & Compilers', topics: ['compiler', 'programming-language'] },
  { id: 'devtools-cli', name: 'DevTools & CLI', topics: ['cli', 'developer-tools'] },
  { id: 'testing-qa', name: 'Testing & QA', topics: ['testing', 'e2e'] },
  { id: 'debugging-perf', name: 'Debugging & Performance', topics: ['debugging', 'performance'] },
  { id: 'libraries-sdks', name: 'Libraries & SDKs', topics: ['sdk', 'library'] },
  { id: 'design-systems-css', name: 'Design Systems & CSS', topics: ['design-system', 'css'] },
  { id: 'browser-extensions', name: 'Browser Extensions', topics: ['browser-extension', 'chrome-extension'] },
  { id: 'scraping-bots', name: 'Web Scraping & Bots', topics: ['web-scraping', 'bot'] },
  { id: 'blockchain-web3', name: 'Blockchain & Web3', topics: ['blockchain', 'web3'] },
  { id: 'hardware-iot', name: 'Hardware, IoT & Robotics', topics: ['iot', 'robotics'] },
  { id: 'media-processing', name: 'Audio, Video & Images', topics: ['computer-vision', 'ffmpeg'] },
  { id: 'networking', name: 'Networking & Protocols', topics: ['networking', 'proxy'] },
  { id: 'self-hosted', name: 'Self-Hosted & Privacy', topics: ['self-hosted', 'privacy'] },
  { id: 'productivity', name: 'Productivity & Utilities', topics: ['productivity', 'utilities'] },
  { id: 'finance-quant', name: 'Finance & Quant', topics: ['quantitative-finance', 'fintech'] },
  { id: 'science-bio', name: 'Science & Math', topics: ['science', 'bioinformatics'] },
  { id: 'docs-awesome', name: 'Docs & Awesome Lists', topics: ['awesome', 'documentation'] },
  { id: 'ecommerce-saas', name: 'E-Commerce & SaaS', topics: ['ecommerce', 'saas'] },
  // 16 expanded real-world GitHub categories (indices 32..47)
  { id: 'open-source-apps', name: 'Open-Source Apps', topics: ['open-source', 'selfhosted'], isNew: true },
  { id: 'low-code', name: 'Low-Code & No-Code', topics: ['low-code', 'no-code'], isNew: true },
  { id: 'serverless-edge', name: 'Serverless & Edge', topics: ['serverless', 'cloudflare-workers'], isNew: true },
  { id: 'realtime-webrtc', name: 'Real-Time & WebRTC', topics: ['websocket', 'webrtc'], isNew: true },
  { id: 'search-vector-dbs', name: 'Search & Vector DBs', topics: ['vector-database', 'elasticsearch'], isNew: true },
  { id: 'queues-streaming', name: 'Queues & Streaming', topics: ['kafka', 'message-queue'], isNew: true },
  { id: 'auth-identity', name: 'Auth & Identity', topics: ['authentication', 'oauth'], isNew: true },
  { id: 'cms-static-sites', name: 'CMS & Static Sites', topics: ['cms', 'static-site-generator'], isNew: true },
  { id: 'email-messaging', name: 'Email & Messaging', topics: ['email', 'smtp'], isNew: true },
  { id: 'maps-geospatial', name: 'Maps & Geospatial', topics: ['gis', 'maps'], isNew: true },
  { id: 'ar-vr-spatial', name: 'AR, VR & Spatial', topics: ['augmented-reality', 'virtual-reality'], isNew: true },
  { id: 'local-first-sync', name: 'Local-First & Sync', topics: ['local-first', 'crdt'], isNew: true },
  { id: 'terminal-shell', name: 'Terminal & Shell', topics: ['zsh', 'tmux'], isNew: true },
  { id: 'music-audio-dev', name: 'Music & Audio Dev', topics: ['audio', 'music'], isNew: true },
  { id: 'education-courses', name: 'Education & Courses', topics: ['tutorial', 'learning'], isNew: true },
  { id: 'dsa-interview', name: 'DSA & Interview Prep', topics: ['algorithms', 'data-structures'], isNew: true },
  // 49th cluster: Unified AI Skills across every major AI model & coding tool
  {
    id: 'ai-skills',
    name: 'AI Skills',
    topics: [
      // Universal / cross-model skill standards
      'agent-skills',
      'ai-skills',
      'skill-md',
      'agents-md',
      'mcp-server',
      'model-context-protocol',
      // Anthropic / Claude / Claude Code
      'claude-skills',
      'claude-code-skills',
      'claude-code',
      'claude-md',
      'awesome-claude-code',
      // OpenAI / Codex / ChatGPT
      'codex-skills',
      'openai-codex',
      'codex-cli',
      'custom-gpts',
      // Google / Gemini / Gemini CLI / Antigravity
      'gemini-skills',
      'gemini-cli',
      'antigravity',
      // Cursor & GitHub Copilot
      'cursor-rules',
      'cursorrules',
      'cursor-skills',
      'copilot-instructions',
      'github-copilot',
      // Windsurf / Cline / Roo Code / Aider / OpenCode
      'windsurfrules',
      'windsurf',
      'cline',
      'roo-code',
      'opencode',
      // Cross-model prompt/skill packs (DeepSeek, Qwen, Llama, Mistral, Ollama)
      'system-prompts',
      'awesome-prompts',
    ],
    isNew: true,
    priorityMatch: true,
  },
];

const CLUSTER_INDEX_MAP = new Map(CATEGORY_TOPICS.map((c, idx) => [c.id, idx]));

// Star-range slices keeping every query under GitHub's 1,000-result cap
const PRIMARY_SLICES = ['stars:>5000', 'stars:1000..5000', 'stars:300..999', 'stars:100..299'];
const FALLBACK_SLICE = 'stars:50..99';

const args = process.argv.slice(2);
const EXPORT_TIERS_ONLY = args.includes('--export-tiers');
const NEW_ONLY = args.includes('--new-only');
const RESET = args.includes('--reset');
const topicEqArg = args.find((a) => a.startsWith('--topic='));
const topicIdxArg = args.indexOf('--topic');
const ONLY_TOPIC = topicEqArg
  ? topicEqArg.split('=')[1]
  : topicIdxArg >= 0 && args[topicIdxArg + 1]
  ? args[topicIdxArg + 1]
  : null;
const pagesArg = args.find((a) => a.startsWith('--pages='));
const MAX_PAGES = Math.max(
  1,
  Math.min(10, Number(pagesArg ? pagesArg.split('=')[1] : process.env.MAX_PAGES || 10))
);
const targetArg = args.find((a) => a.startsWith('--target='));
const TARGET_UNIQUE = Number(targetArg ? targetArg.split('=')[1] : process.env.TARGET_UNIQUE || 50000);
const TOKEN = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
const DELAY_MS = TOKEN ? 2100 : 6800;

const DATA_DIR = path.resolve('public/data');
const TOPICS_DIR = path.join(DATA_DIR, 'topics');
const STARS_FILE = path.join(DATA_DIR, 'stars-compact.json');
const META_FILE = path.join(DATA_DIR, 'meta.json');
const LEGACY_REPOS_FILE = path.join(DATA_DIR, 'repos.json');
const STATE_FILE = path.resolve('scripts/.fetch-state-50k.json');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function trimDate(iso) {
  if (!iso || typeof iso !== 'string') return '';
  return iso.slice(0, 10);
}

function toCompact(raw, clusterIndex) {
  const n = raw.n ?? raw.full_name;
  const rawDesc = raw.d ?? raw.description ?? 'Public GitHub repository.';
  const d = String(rawDesc).trim().replace(/\s+/g, ' ').slice(0, 140);
  const topics = Array.isArray(raw.t)
    ? raw.t.slice(0, 3)
    : Array.isArray(raw.topics)
    ? raw.topics.slice(0, 3)
    : [];

  return {
    i: raw.i ?? raw.id ?? null,
    n,
    d,
    s: Number(raw.s ?? raw.stargazers_count ?? 0),
    f: Number(raw.f ?? raw.forks_count ?? 0),
    l: raw.l ?? raw.language ?? null,
    t: topics,
    c: trimDate(raw.c ?? raw.created_at),
    p: trimDate(raw.p ?? raw.pushed_at),
    g: typeof clusterIndex === 'number' ? clusterIndex : 0,
  };
}

async function readJsonSafe(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
}

async function fetchQueryPage(query, page, attempt = 1) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100&page=${page}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'github-galaxy-50k/6.0',
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

  let res;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    if (attempt <= 3) {
      console.warn(`  [network retry ${attempt}] ${query} p${page} — ${err.message}`);
      await sleep(5000 * attempt);
      return fetchQueryPage(query, page, attempt + 1);
    }
    return { items: [], stop: false, failed: true };
  }

  if (res.status === 403 || res.status === 429) {
    if (attempt > 6) {
      console.warn(`  [rate-limit skip] ${query} p${page} after 6 retries`);
      return { items: [], stop: false, failed: true };
    }
    const resetHeader = res.headers.get('x-ratelimit-reset');
    const retryAfter = res.headers.get('retry-after');
    let waitMs = 62000;
    if (retryAfter && !Number.isNaN(Number(retryAfter))) {
      waitMs = Math.max(5000, Number(retryAfter) * 1000 + 1500);
    } else if (resetHeader && !Number.isNaN(Number(resetHeader))) {
      const targetMs = Number(resetHeader) * 1000 - Date.now() + 2000;
      if (targetMs > 0) waitMs = Math.min(125000, Math.max(5000, targetMs));
    }
    console.warn(
      `  [rate-limit ${res.status}] waiting ${Math.ceil(waitMs / 1000)}s for ${query} p${page} (retry ${attempt})...`
    );
    await sleep(waitMs);
    return fetchQueryPage(query, page, attempt + 1);
  }

  if (res.status === 422) {
    return { items: [], stop: true, failed: false };
  }

  if (!res.ok) {
    console.warn(`  [HTTP ${res.status}] ${query} p${page}`);
    return { items: [], stop: false, failed: true };
  }

  const data = await res.json();
  const items = Array.isArray(data.items) ? data.items : [];
  return { items, stop: items.length < 100, failed: false };
}

async function exportTwoTierFiles(byId, completedSlices = null) {
  await mkdir(TOPICS_DIR, { recursive: true });
  await mkdir(path.dirname(STATE_FILE), { recursive: true });

  const grouped = Array.from({ length: CATEGORY_TOPICS.length }, () => []);
  for (const repo of byId.values()) {
    const g = repo.g >= 0 && repo.g < CATEGORY_TOPICS.length ? repo.g : 0;
    grouped[g].push(repo);
  }

  const starsCompact = [];
  const countsByCluster = {};
  let totalTopicBytes = 0;

  for (let g = 0; g < CATEGORY_TOPICS.length; g++) {
    const cat = CATEGORY_TOPICS[g];
    const list = grouped[g];
    list.sort((a, b) => b.s - a.s);
    countsByCluster[cat.id] = list.length;

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      starsCompact.push([r.i ?? 0, g, r.s, r.n]);
    }

    const topicJson = JSON.stringify(list);
    totalTopicBytes += Buffer.byteLength(topicJson, 'utf8');
    await writeFile(path.join(TOPICS_DIR, `${cat.id}.json`), topicJson);
  }

  const starsJson = JSON.stringify(starsCompact);
  const starsBytes = Buffer.byteLength(starsJson, 'utf8');
  await writeFile(STARS_FILE, starsJson);

  const meta = {
    format: 'v2-2tier',
    totalUnique: starsCompact.length,
    topicCount: CATEGORY_TOPICS.length,
    countsByCluster,
    updatedAt: new Date().toISOString(),
  };
  await writeFile(META_FILE, JSON.stringify(meta, null, 2));

  if (completedSlices) {
    await writeFile(
      STATE_FILE,
      JSON.stringify(
        {
          completedSlices: Array.from(completedSlices),
          totalUnique: starsCompact.length,
          countsByCluster,
          updatedAt: meta.updatedAt,
        },
        null,
        2
      )
    );
  }

  return {
    totalUnique: starsCompact.length,
    starsMB: (starsBytes / 1024 / 1024).toFixed(2),
    topicsMB: (totalTopicBytes / 1024 / 1024).toFixed(2),
    countsByCluster,
  };
}

async function loadExistingRepos() {
  const byId = new Map();
  const seenIds = new Set();

  const addRecord = (r, forcedG) => {
    const n = r.n ?? r.full_name;
    if (!n) return;
    const rawG = forcedG ?? r.g ?? r.cluster;
    const g =
      typeof rawG === 'number'
        ? rawG
        : CLUSTER_INDEX_MAP.has(rawG)
        ? CLUSTER_INDEX_MAP.get(rawG)
        : 0;
    const compact = toCompact(r, g);
    if (compact.i != null) {
      if (seenIds.has(compact.i)) return;
      seenIds.add(compact.i);
      byId.set(`i:${compact.i}`, compact);
    } else {
      const k = `n:${compact.n.toLowerCase()}`;
      if (!byId.has(k)) byId.set(k, compact);
    }
  };

  // Load legacy public/data/repos.json first (if present), then merge any 2-tier topic files
  const legacy = await readJsonSafe(LEGACY_REPOS_FILE);
  if (Array.isArray(legacy)) {
    for (const r of legacy) addRecord(r);
  }

  const meta = await readJsonSafe(META_FILE);
  if (meta && meta.format === 'v2-2tier') {
    for (let g = 0; g < CATEGORY_TOPICS.length; g++) {
      const list = await readJsonSafe(path.join(TOPICS_DIR, `${CATEGORY_TOPICS[g].id}.json`));
      if (Array.isArray(list)) {
        for (const r of list) addRecord(r, g);
      }
    }
  }

  return { byId, seenIds };
}

async function main() {
  if (RESET) {
    await unlink(STATE_FILE).catch(() => {});
    console.log('Reset enabled — cleared scripts/.fetch-state-50k.json.');
  }

  const { byId, seenIds } = await loadExistingRepos();
  let completedSlices = new Set();

  if (!RESET && !EXPORT_TIERS_ONLY) {
    const state = await readJsonSafe(STATE_FILE);
    if (state && Array.isArray(state.completedSlices)) {
      completedSlices = new Set(state.completedSlices);
      console.log(
        `Resuming from scripts/.fetch-state-50k.json (${completedSlices.size} slice(s) done, ${byId.size.toLocaleString()} unique repos loaded).`
      );
    } else {
      console.log(`Loaded ${byId.size.toLocaleString()} existing unique repos.`);
    }
  }

  if (EXPORT_TIERS_ONLY) {
    const stats = await exportTwoTierFiles(byId);
    console.log(
      `Exported 2-tier dataset: ${stats.totalUnique.toLocaleString()} unique repos across 48 topics\n` +
        `  stars-compact.json : ${stats.starsMB} MB\n` +
        `  topics/*.json      : ${stats.topicsMB} MB total`
    );
    return;
  }

  const activeIndices = ONLY_TOPIC
    ? CATEGORY_TOPICS.map((c, idx) => (c.id === ONLY_TOPIC ? idx : -1)).filter((idx) => idx >= 0)
    : CATEGORY_TOPICS.map((c, idx) => (NEW_ONLY ? (c.isNew ? idx : -1) : idx)).filter(
        (idx) => idx >= 0
      );

  if (ONLY_TOPIC && activeIndices.length === 0) {
    console.error(`Unknown --topic "${ONLY_TOPIC}". Valid IDs: ${CATEGORY_TOPICS.map((c) => c.id).join(', ')}`);
    process.exit(1);
  }

  // Fill smallest / empty topics first so all galaxies populate right away
  const clusterCount = (g) => {
    let count = 0;
    for (const r of byId.values()) if (r.g === g) count++;
    return count;
  };
  activeIndices.sort((a, b) => clusterCount(a) - clusterCount(b));

  console.log(
    ONLY_TOPIC
      ? `Fetching single topic "${ONLY_TOPIC}" (${CATEGORY_TOPICS[activeIndices[0]].topics.length} slugs) | auth=${TOKEN ? 'GITHUB_TOKEN' : 'anonymous'} | delay=${DELAY_MS}ms`
      : `Target: ${TARGET_UNIQUE.toLocaleString()} unique repos across ${activeIndices.length} topics | auth=${TOKEN ? 'GITHUB_TOKEN' : 'anonymous'} | delay=${DELAY_MS}ms`
  );

  let reqCount = 0;

  // Priority slug check so AI Skills captures matching repos even if already present in general AI clusters
  const prioritySlugs = new Set(
    CATEGORY_TOPICS.filter((c) => c.priorityMatch).flatMap((c) => c.topics.map((t) => t.toLowerCase()))
  );

  const runSlice = async (g, cat, slug, range) => {
    const sliceKey = `${cat.id}:${slug}:${range}`;
    if (!ONLY_TOPIC && completedSlices.has(sliceKey)) return;
    if (!ONLY_TOPIC && byId.size >= TARGET_UNIQUE) return;

    const query = range ? `topic:${slug} ${range}` : `topic:${slug}`;
    let failedAny = false;

    for (let page = 1; page <= MAX_PAGES; page++) {
      if (!ONLY_TOPIC && byId.size >= TARGET_UNIQUE) break;
      if (reqCount > 0) await sleep(DELAY_MS);
      reqCount++;

      const res = await fetchQueryPage(query, page);
      if (res.failed) {
        failedAny = true;
        continue;
      }

      let addedPage = 0;
      let reassignedPage = 0;
      for (const raw of res.items) {
        if (!raw || raw.id == null || !raw.full_name) continue;
        const existingKey = `i:${raw.id}`;
        if (seenIds.has(raw.id)) {
          // Allow priority clusters like "ai-skills" to reclaim matching repos from general clusters
          if (cat.priorityMatch) {
            const existing = byId.get(existingKey);
            if (existing && existing.g !== g) {
              existing.g = g;
              reassignedPage++;
            } else if (existing && Array.isArray(raw.topics) && raw.topics.some((t) => prioritySlugs.has(t.toLowerCase()))) {
              existing.g = g;
            }
          }
          continue;
        }
        seenIds.add(raw.id);
        byId.set(existingKey, toCompact(raw, g));
        addedPage++;
        if (!ONLY_TOPIC && byId.size >= TARGET_UNIQUE) break;
      }

      const label = range || 'all';
      console.log(
        `[${g + 1}/${CATEGORY_TOPICS.length}] ${cat.id} | ${slug} (${label}) p${page} -> +${addedPage} new${reassignedPage ? `, ${reassignedPage} moved` : ''} (total: ${byId.size.toLocaleString()})`
      );

      if (res.stop) break;
    }

    if (!failedAny) completedSlices.add(sliceKey);
    await exportTwoTierFiles(byId, completedSlices);
  };

  // Single-topic quick mode (--topic ai-skills): fetch all slugs directly without 50k cap blocking
  if (ONLY_TOPIC) {
    const g = activeIndices[0];
    const cat = CATEGORY_TOPICS[g];
    for (const slug of cat.topics) {
      await runSlice(g, cat, slug, '');
    }
  } else {
    // Pass 1: primary star-range slices across all topics
    for (const g of activeIndices) {
      if (byId.size >= TARGET_UNIQUE) break;
      const cat = CATEGORY_TOPICS[g];
      for (const slug of cat.topics) {
        if (byId.size >= TARGET_UNIQUE) break;
        for (const range of PRIMARY_SLICES) {
          if (byId.size >= TARGET_UNIQUE) break;
          await runSlice(g, cat, slug, range);
        }
      }
    }

    // Pass 2: stars:50..99 fallback ONLY if total unique is still under 50,000
    if (byId.size < TARGET_UNIQUE) {
      console.log(
        `\nTotal ${byId.size.toLocaleString()} < ${TARGET_UNIQUE.toLocaleString()} — running ${FALLBACK_SLICE} fallback pass...`
      );
      for (const g of activeIndices) {
        if (byId.size >= TARGET_UNIQUE) break;
        const cat = CATEGORY_TOPICS[g];
        for (const slug of cat.topics) {
          if (byId.size >= TARGET_UNIQUE) break;
          await runSlice(g, cat, slug, FALLBACK_SLICE);
        }
      }
    }
  }

  const finalStats = await exportTwoTierFiles(byId, completedSlices);
  console.log('\n=== FINAL 2-TIER DATASET SUMMARY ===');
  for (const g of ONLY_TOPIC ? activeIndices : CATEGORY_TOPICS.map((_, i) => i)) {
    const cat = CATEGORY_TOPICS[g];
    console.log(`  ${cat.id.padEnd(22)} ${String(finalStats.countsByCluster[cat.id] || 0).padStart(5)}  (${cat.name})`);
  }
  console.log(
    `\nTotal unique repos saved: ${finalStats.totalUnique.toLocaleString()} | ` +
      `stars-compact.json: ${finalStats.starsMB} MB | topics/*.json: ${finalStats.topicsMB} MB`
  );
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
