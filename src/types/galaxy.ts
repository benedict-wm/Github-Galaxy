export type ClusterId =
  | 'ai-llms'
  | 'ai-agents'
  | 'ml-deep-learning'
  | 'data-science'
  | 'web-frontend'
  | 'backend-apis'
  | 'fullstack'
  | 'mobile-apps'
  | 'game-dev-3d'
  | 'cybersecurity'
  | 'devops-cloud'
  | 'containers-k8s'
  | 'databases'
  | 'systems-os'
  | 'languages-compilers'
  | 'devtools-cli'
  | 'testing-qa'
  | 'debugging-perf'
  | 'libraries-sdks'
  | 'design-systems-css'
  | 'browser-extensions'
  | 'scraping-bots'
  | 'blockchain-web3'
  | 'hardware-iot'
  | 'media-processing'
  | 'networking'
  | 'self-hosted'
  | 'productivity'
  | 'finance-quant'
  | 'science-bio'
  | 'docs-awesome'
  | 'ecommerce-saas'
  | 'open-source-apps'
  | 'low-code'
  | 'serverless-edge'
  | 'realtime-webrtc'
  | 'search-vector-dbs'
  | 'queues-streaming'
  | 'auth-identity'
  | 'cms-static-sites'
  | 'email-messaging'
  | 'maps-geospatial'
  | 'ar-vr-spatial'
  | 'local-first-sync'
  | 'terminal-shell'
  | 'music-audio-dev'
  | 'education-courses'
  | 'dsa-interview'
  | 'ai-skills';

export type SortMode =
  | 'top-stars'
  | 'hidden-gems'
  | 'most-popular'
  | 'hype-trending'
  | 'newly-created';

export interface ClusterDef {
  id: ClusterId;
  name: string;
  shortName: string;
  description: string;
  primaryTopic: string; // Used when fetching extra live repos on cluster click
  position: [number, number, number];
  radius: number;
  coreColor: string;
  midColor: string;
  outerColor: string;
  accentColor: string;
  dustCount: number;
  keywords: string[];
}

export interface RepoItem {
  id?: number;
  full_name: string;
  description: string;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  topics: string[];
  created_at: string;
  pushed_at: string;
  html_url: string;
  cluster: ClusterId;
  avatar_url?: string;
  isLive?: boolean;
  isFresh?: boolean;
  isDetailsLoaded?: boolean;
}

export interface PositionedRepo extends RepoItem {
  index: number;
  position: [number, number, number];
  normRank: number; // 0..1 within cluster (1 = highest stars)
  trendingScore: number; // 0..1 normalized
  isTrending: boolean;
  baseSize: number;
  seed: number;
}

export interface WarpTarget {
  type: 'universe' | 'cluster' | 'repo';
  position: [number, number, number];
  lookAt: [number, number, number];
  duration: number;
  clusterId?: ClusterId;
  repoName?: string;
  isSearchWarp?: boolean;
  id: number;
}

export interface HoverInfo {
  repo: PositionedRepo;
  x: number;
  y: number;
}

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'info' | 'warning' | 'success' | 'error';
}
