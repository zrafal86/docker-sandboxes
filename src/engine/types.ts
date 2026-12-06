export type WorkspaceMode = 'direct' | 'clone' | 'mountless';
export type SandboxStatus = 'running' | 'stopped';
export type Preset = 'allow-all' | 'balanced' | 'deny-all';
export type Decision = 'allow' | 'deny';
export type ProxyKind = 'forward' | 'transparent';

export interface Sandbox {
  name: string;
  agent: string;
  status: SandboxStatus;
  workspace: string | null;
  mode: WorkspaceMode;
  pageSize: string;
  kits: string[];
  skills: 'off' | 'readonly' | 'readwrite';
  rootSize: string;
  createdAt: number;
  /** Pliki widoczne wewnątrz sandboxa (ścieżka -> treść). */
  files: Record<string, string>;
  published: string[];
}

export interface Rule {
  id: string;
  decision: Decision;
  resource: string;
  /** 'global' albo nazwa sandboxa */
  scope: string;
  source: 'default' | 'added';
}

export interface Secret {
  service: string;
  scope: string; // 'global' | sandbox name
  via: 'token' | 'command' | 'stdin' | 'prompt';
  command?: string;
}

export interface McpServer {
  name: string;
  url: string;
  enabledFor: string[];
}

export interface LogEntry {
  sandbox: string;
  host: string;
  port: number;
  decision: Decision;
  proxy: ProxyKind;
  rule: string;
  count: number;
}

/** Zdarzenia służą do sprawdzania warunków misji. */
export type SimEvent =
  | { type: 'cmd'; name: string; raw: string }
  | { type: 'host'; raw: string }
  | { type: 'net'; sandbox: string; host: string; port: number; ok: boolean; injected: string | null; proxy: ProxyKind }
  | { type: 'stop'; sandbox: string }
  | { type: 'resume'; sandbox: string }
  | { type: 'rm'; sandbox: string }
  | { type: 'reset' }
  | { type: 'daemon-restart' }
  | { type: 'diagnose' };

export interface SimState {
  hostOs: 'linux' | 'macos' | 'windows';
  arch: 'amd64' | 'arm64';
  cwd: string;
  home: string;
  loggedIn: boolean;
  daemonOk: boolean;
  sandboxes: Sandbox[];
  policyPreset: Preset | null;
  rules: Rule[];
  secrets: Secret[];
  mcp: McpServer[];
  settings: Record<string, string>;
  log: LogEntry[];
  /** katalogi hosta (ścieżka -> pliki) */
  hostDirs: Record<string, Record<string, string>>;
  /** zdalne repozytoria git dodane w katalogach hosta (np. sandbox-<name> w trybie --clone) */
  hostRemotes: Record<string, string[]>;
  events: SimEvent[];
  nextRuleId: number;
  clock: number;
}

export interface CmdResult {
  out: string;
  /** dodatkowa wskazówka dydaktyczna (wyświetlana na żółto) */
  note?: string;
  error?: boolean;
  clear?: boolean;
}
