import { deepClone } from './progress';
import { L } from '../i18n';
import type { CmdResult, Preset, Rule, Sandbox, SimState, WorkspaceMode } from './types';
import { evaluate, isHostLocal, presetRules, proxyKindFor, SERVICE_HOSTS } from './network';

/* ------------------------------------------------------------------ */
/* Stan początkowy                                                     */
/* ------------------------------------------------------------------ */

export const BUILTIN_AGENTS = [
  'claude', 'codex', 'copilot', 'cursor', 'devin', 'docker-agent', 'droid', 'kiro', 'opencode', 'shell',
];

export const AGENT_LABELS: Record<string, string> = {
  claude: 'Claude Code', codex: 'Codex', copilot: 'Copilot', cursor: 'Cursor', devin: 'Devin',
  'docker-agent': 'Docker Agent', droid: 'Droid', kiro: 'Kiro', opencode: 'OpenCode', shell: 'Shell',
};

export const SECRET_SERVICES = [
  'anthropic', 'copilot', 'cursor', 'devin', 'droid', 'github', 'google', 'groq', 'mistral', 'nebius',
  'openai', 'openrouter', 'xai',
];

export const DEFAULT_SETTINGS: Record<string, string> = {
  'kit.allowedSources': '["docker.io/"]',
  'skills.defaultMode': 'readonly',
  'ssh.agentForwardingEnabled': 'true',
  'telemetry.disabled': 'false',
  'clipboard.imagePaste': 'false',
};

export function createState(overrides: Partial<SimState> = {}): SimState {
  const home = overrides.home ?? '/home/dev';
  return {
    hostOs: 'linux',
    arch: 'amd64',
    cwd: home,
    home,
    loggedIn: true,
    daemonOk: true,
    sandboxes: [],
    policyPreset: null,
    rules: [],
    secrets: [],
    mcp: [],
    settings: { ...DEFAULT_SETTINGS },
    log: [],
    hostDirs: {
      [home]: {},
      [`${home}/my-project`]: { 'package.json': '{ "name": "my-project" }', 'index.js': 'console.log("hi")', '.git/HEAD': 'ref: refs/heads/main' },
      [`${home}/.config/sandboxes`]: { 'daemon.json': '{}' },
    },
    hostRemotes: {},
    events: [],
    nextRuleId: 1,
    clock: 0,
    ...overrides,
  };
}

/** Pomocnik dla treści misji: tworzy sandbox bez przechodzenia przez komendy. */
export function makeSandbox(p: Partial<Sandbox> & { name: string }): Sandbox {
  return {
    agent: 'claude',
    status: 'running',
    workspace: null,
    mode: 'mountless',
    pageSize: '4k',
    kits: [],
    skills: 'readonly',
    rootSize: '20g',
    createdAt: 0,
    files: {},
    published: [],
    ...p,
  };
}

/** Aplikuje preset jak `sbx policy init`. */
export function applyPreset(s: SimState, preset: Preset): void {
  s.policyPreset = preset;
  const rules = presetRules(preset, s.nextRuleId);
  s.nextRuleId += rules.length;
  s.rules.push(...rules);
}

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */

export function tokenize(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q: string | null = null;
  let has = false;
  for (const c of line) {
    if (q) {
      if (c === q) q = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      q = c;
      has = true;
    } else if (/\s/.test(c)) {
      if (cur || has) out.push(cur);
      cur = '';
      has = false;
    } else cur += c;
  }
  if (cur || has) out.push(cur);
  return out;
}

interface Parsed {
  flags: Record<string, string | true | string[]>;
  pos: string[];
  rest: string[];
}

/**
 * Prosty parser flag. `vals` = flagi przyjmujące wartość (z aliasami), `multi` = powtarzalne.
 * Pierwszy pozycyjny argument po `stopAfterPos` pozycyjnych kończy parsowanie flag (dla exec).
 */
function parseArgs(args: string[], vals: string[] = [], multi: string[] = [], stopAfterPos = Infinity): Parsed {
  const flags: Parsed['flags'] = {};
  const pos: string[] = [];
  let rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (pos.length >= stopAfterPos) {
      rest = args.slice(i);
      break;
    }
    if (a === '--') {
      rest = args.slice(i + 1);
      break;
    }
    if (a.startsWith('-') && a.length > 1) {
      let [k, v] = a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined];
      // łączone krótkie flagi, np. -it
      if (/^-[a-z]{2,}$/i.test(k)) {
        for (const ch of k.slice(1)) flags['-' + ch] = true;
        continue;
      }
      if (vals.includes(k)) {
        if (v === undefined) v = args[++i];
        if (v === undefined) throw new SimError(`flag needs an argument: ${k}`);
        if (multi.includes(k)) {
          const prev = flags[k];
          flags[k] = Array.isArray(prev) ? [...prev, v] : [v];
        } else flags[k] = v;
      } else flags[k] = v ?? true;
    } else pos.push(a);
  }
  return { flags, pos, rest };
}

class SimError extends Error {
  note?: string;
  constructor(msg: string, note?: string) {
    super(msg);
    this.note = note;
  }
}

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : Array.isArray(v) ? v[v.length - 1] : undefined);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function resolvePath(s: SimState, p: string): string {
  let r = p.replace(/^~(?=\/|$)/, s.home);
  if (!r.startsWith('/')) r = `${s.cwd}/${r}`;
  const parts: string[] = [];
  for (const seg of r.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return '/' + parts.join('/');
}

const base = (p: string) => p.split('/').filter(Boolean).pop() ?? 'root';

function table(rows: string[][]): string {
  const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] ?? '').length)));
  return rows.map((r) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(w[i] + 2))).join('')).join('\n');
}

function findSb(s: SimState, name: string): Sandbox {
  const sb = s.sandboxes.find((x) => x.name === name);
  if (!sb) throw new SimError(`Error: sandbox "${name}" not found`, L('Listę sandboxów pokaże `sbx ls`.', '`sbx ls` lists the sandboxes.'));
  return sb;
}

function workspaceFiles(s: SimState, sb: Sandbox): Record<string, string> {
  if (sb.mode === 'direct' && sb.workspace) return s.hostDirs[sb.workspace] ?? {};
  return sb.files;
}

function sandboxWorkdir(sb: Sandbox): string {
  return sb.mode === 'mountless' ? '/home/agent/workspace' : sb.workspace!;
}

function kitAllowed(s: SimState, ref: string): boolean {
  if (/^(\.\.?\/|\/)/.test(ref)) return true; // lokalny katalog / zip
  let allowed: string[] = [];
  try {
    allowed = JSON.parse(s.settings['kit.allowedSources'] ?? '[]');
  } catch {
    allowed = [];
  }
  const norm = ref.replace(/^git\+/, '').replace(/^(https?|oci):\/\//, '');
  return allowed.some((a) => norm.startsWith(a));
}

function isKitRef(x: string): boolean {
  return x.includes('/') || x.startsWith('git+');
}

function secretFor(s: SimState, service: string, sandbox: string) {
  return (
    s.secrets.find((x) => x.service === service && x.scope === sandbox) ??
    s.secrets.find((x) => x.service === service && x.scope === 'global')
  );
}

function requireDaemon(s: SimState) {
  if (!s.daemonOk)
    throw new SimError(
      'Error: cannot connect to sandboxd: context deadline exceeded',
      L('Demon nie odpowiada. Zacznij od `sbx diagnose`, potem `sbx daemon restart`. `sbx reset` to ostateczność (kasuje wszystkie sandboxy!).', 'The daemon is not responding. Start with `sbx diagnose`, then `sbx daemon restart`. `sbx reset` is the last resort (it deletes all sandboxes!).'),
    );
}

function requireLogin(s: SimState) {
  if (!s.loggedIn) throw new SimError('Error: not signed in. Run: sbx login', L('Sandboxy wymagają zalogowania do konta Docker (`sbx login`).', 'Sandboxes require signing in to a Docker account (`sbx login`).'));
}

/* ------------------------------------------------------------------ */
/* Ruch sieciowy z wnętrza sandboxa                                     */
/* ------------------------------------------------------------------ */

function netAttempt(s: SimState, sb: Sandbox, host: string, port: number, scheme: string): { ok: boolean; out: string; note?: string } {
  if (isHostLocal(host)) {
    s.events.push({ type: 'net', sandbox: sb.name, host, port, ok: false, injected: null, proxy: 'transparent' });
    return {
      ok: false,
      out: `curl: (7) Failed to connect to ${host} port ${port}: Connection refused`,
      note: L('localhost wewnątrz sandboxa to microVM, a nie Twój host. Usługi hosta nie są dostępne przez 127.0.0.1. To oczekiwane zachowanie, a nie błąd.', 'localhost inside the sandbox is the microVM, not your host. Host services are not reachable via 127.0.0.1. This is expected, not a bug.'),
    };
  }
  const proxy = proxyKindFor(port, scheme);
  const v = evaluate(s, sb.name, host, port);
  const existing = s.log.find((l) => l.sandbox === sb.name && l.host === host && l.port === port && l.decision === v.decision);
  if (existing) existing.count++;
  else s.log.push({ sandbox: sb.name, host, port, decision: v.decision, proxy, rule: v.rule, count: 1 });

  if (v.decision === 'deny') {
    s.events.push({ type: 'net', sandbox: sb.name, host, port, ok: false, injected: null, proxy });
    return {
      ok: false,
      out:
        proxy === 'forward'
          ? `curl: (56) CONNECT tunnel failed, response 403\n[sbx proxy] blocked ${host}:${port} — ${v.rule}`
          : `Connection to ${host} port ${port} closed by proxy — ${v.rule}`,
      note: L(`Ruch wychodzący jest deny-by-default. Sprawdź \`sbx policy ls\` / \`sbx policy log\`, a jeśli to zamierzone, dodaj regułę: sbx policy allow network ${host}`, `Outbound traffic is deny-by-default. Check \`sbx policy ls\` / \`sbx policy log\`, and if this is intended, add a rule: sbx policy allow network ${host}`),
    };
  }
  let injected: string | null = null;
  let note: string | undefined;
  const service = SERVICE_HOSTS[host];
  if (service) {
    const sec = secretFor(s, service, sb.name);
    if (sec && scheme === 'https') injected = service;
    else if (sec && scheme === 'http')
      note = L('Poświadczenia są wstrzykiwane tylko przy HTTPS. Zwykły HTTP przechodzi bez podmiany sentinela.', 'Credentials are injected only over HTTPS. Plain HTTP passes through without swapping the sentinel.');
    else if (!sec) note = L(`Brak sekretu dla usługi "${service}". Agent dostanie 401. Dodaj: sbx secret set ${service}`, `No secret for service "${service}". The agent will get a 401. Add one: sbx secret set ${service}`);
  }
  s.events.push({ type: 'net', sandbox: sb.name, host, port, ok: true, injected, proxy });
  let out = `HTTP/2 ${service && !injected ? 401 : 200}  (${host}, via ${proxy} proxy, ${v.rule})`;
  if (injected)
    out =
      L(`> Authorization: Bearer proxy-managed     ← sentinel widziany przez agenta\n`, `> Authorization: Bearer proxy-managed     ← sentinel seen by the agent\n`) +
      L(`[sbx proxy] ${v.rule} → podmieniono nagłówek na prawdziwy sekret "${injected}" (wartość nie opuściła hosta)\n`, `[sbx proxy] ${v.rule} → header swapped for the real secret "${injected}" (the value never left the host)\n`) +
      `HTTP/2 200`;
  return { ok: true, out, note };
}

function parseUrl(u: string): { scheme: string; host: string; port: number } {
  const m = u.match(/^(?:(https?):\/\/)?([^/:]+|\[[^\]]+\])(?::(\d+))?/);
  if (!m) throw new SimError(`curl: (3) URL rejected: ${u}`);
  const scheme = m[1] ?? 'http';
  const port = m[3] ? Number(m[3]) : scheme === 'https' ? 443 : 80;
  return { scheme, host: m[2], port };
}

/* ------------------------------------------------------------------ */
/* sbx exec — komendy wewnątrz sandboxa                                  */
/* ------------------------------------------------------------------ */

function execInside(s: SimState, sb: Sandbox, cmd: string[], user: string): CmdResult {
  const [c, ...a] = cmd;
  const files = workspaceFiles(s, sb);
  const wd = sandboxWorkdir(sb);
  switch (c) {
    case undefined:
      throw new SimError('Error: requires at least 2 arg(s): SANDBOX COMMAND');
    case 'bash':
    case 'sh':
      return { out: L('(symulator nie obsługuje sesji interaktywnej — wpisz pojedynczą komendę, np. sbx exec NAME ls)', '(the simulator has no interactive session — type a single command, e.g. sbx exec NAME ls)') };
    case 'whoami':
      return { out: user };
    case 'pwd':
      return { out: wd };
    case 'uname':
      return { out: L(`Linux ${sb.name} 6.12.0-sbx #1 SMP (własne jądro microVM)`, `Linux ${sb.name} 6.12.0-sbx #1 SMP (the microVM\'s own kernel)`) };
    case 'ls': {
      const target = a.filter((x) => !x.startsWith('-'))[0];
      if (target && /^\/home\/(?!agent)/.test(target) && target !== wd && !target.startsWith(wd))
        return { out: `ls: cannot access '${target}': No such file or directory`, error: true, note: L('Z wnętrza sandboxa widać tylko workspace. Reszta systemu plików hosta jest poza microVM.', 'From inside the sandbox only the workspace is visible. The rest of the host file system is outside the microVM.') };
      if (target === '/run/sandbox/source' && sb.mode === 'clone')
        return { out: Object.keys(s.hostDirs[sb.workspace!] ?? {}).join('  ') + '\n(read-only: oryginalne repo z hosta)' };
      const names = Object.keys(files)
        .filter((f) => (a.includes('-a') || a.includes('-la') ? true : !f.startsWith('.')))
        .map((f) => f.split('/')[0]);
      return { out: [...new Set(names)].join('  ') || '(pusty katalog)' };
    }
    case 'cat': {
      const f = a[0]?.replace(`${wd}/`, '');
      if (f && files[f] !== undefined) return { out: files[f] };
      return { out: `cat: ${a[0]}: No such file or directory`, error: true };
    }
    case 'touch':
    case 'echo': {
      const gt = a.indexOf('>');
      if (c === 'echo' && gt === -1) {
        const val = a.join(' ').replace(/\$([A-Z_]+)/g, (_, v: string) => {
          const svc = v.replace(/_API_KEY|_TOKEN/, '').toLowerCase();
          return secretFor(s, svc, sb.name) ? 'proxy-managed' : '';
        });
        return { out: val, note: val.includes('proxy-managed') ? L('Agent widzi tylko sentinel. Prawdziwą wartość podstawia proxy na hoście.', 'The agent sees only the sentinel. The host proxy substitutes the real value.') : undefined };
      }
      const name = (c === 'touch' ? a[0] : a[gt + 1])?.replace(`${wd}/`, '');
      if (!name) throw new SimError(`${c}: missing operand`);
      files[name] = c === 'echo' ? a.slice(0, gt).join(' ') : '';
      return { out: '', note: sb.mode === 'direct' ? L('Tryb direct: plik od razu pojawił się też na hoście.', 'Direct mode: the file also appeared on the host right away.') : undefined };
    }
    case 'rm': {
      const name = a.filter((x) => !x.startsWith('-'))[0]?.replace(`${wd}/`, '');
      if (name) for (const k of Object.keys(files)) if (k === name || k.startsWith(name + '/')) delete files[k];
      return { out: '' };
    }
    case 'sudo':
      return execInside(s, sb, a, 'root');
    case 'getconf':
      if (a[0] === 'PAGESIZE') return { out: String({ '4k': 4096, '16k': 16384, '64k': 65536 }[sb.pageSize] ?? 4096) };
      return { out: '' };
    case 'ping':
      return {
        out: `ping: sendmsg: Operation not permitted`,
        error: true,
        note: L('ICMP jest zawsze blokowany. Żadna reguła polityki tego nie zmieni.', 'ICMP is always blocked. No policy rule will change that.'),
      };
    case 'curl':
    case 'wget': {
      const url = a.filter((x) => !x.startsWith('-'))[0];
      if (!url) throw new SimError(`${c}: no URL specified`);
      const u = parseUrl(url);
      const r = netAttempt(s, sb, u.host, u.port, u.scheme);
      return { out: r.out, note: r.note, error: !r.ok };
    }
    case 'ssh': {
      const target = a.filter((x) => !x.startsWith('-'))[0] ?? '';
      const host = target.split('@').pop()!;
      const r = netAttempt(s, sb, host, 22, 'ssh');
      if (!r.ok) return { out: r.out, note: r.note, error: true };
      const fwd = s.settings['ssh.agentForwardingEnabled'] === 'true';
      return {
        out: fwd
          ? `Hi dev! You've successfully authenticated.`
          : 'git@github.com: Permission denied (publickey).',
        note: fwd
          ? L('Ruch SSH (port 22) przeszedł przez transparent proxy. Klucz prywatny został na hoście, a działa SSH agent forwarding.', 'SSH traffic (port 22) went through the transparent proxy. The private key stayed on the host; SSH agent forwarding did the work.')
          : L('SSH agent forwarding jest wyłączony (ssh.agentForwardingEnabled=false).', 'SSH agent forwarding is off (ssh.agentForwardingEnabled=false).'),
        error: !fwd,
      };
    }
    case 'npm':
    case 'pnpm':
    case 'yarn': {
      if (a[0] === 'run' && a[1] === 'build') {
        if (sb.pageSize !== '4k')
          return {
            out: `<jemalloc>: Unsupported system page size\nnode: terminate called after throwing an instance of 'std::bad_alloc'\nexit status 134`,
            error: true,
            note: L(`Strona pamięci w tym sandboxie to ${sb.pageSize}. Niektóre narzędzia (jemalloc) wymagają 4k. Rozwiązanie: utwórz sandbox ponownie z --page-size 4k (flaga działa tylko przy tworzeniu).`, `The memory page size in this sandbox is ${sb.pageSize}. Some tools (jemalloc) need 4k. Fix: recreate the sandbox with --page-size 4k (the flag only works at creation).`),
          };
        return { out: '> build\n✓ built in 2.1s' };
      }
      const r = netAttempt(s, sb, 'registry.npmjs.org', 443, 'https');
      return { out: r.ok ? `added 42 packages in 3s` : `npm error code E403\n${r.out}`, note: r.note, error: !r.ok };
    }
    case 'pip':
    case 'pip3': {
      const r = netAttempt(s, sb, 'pypi.org', 443, 'https');
      return { out: r.ok ? 'Successfully installed' : `ERROR: Could not install packages\n${r.out}`, note: r.note, error: !r.ok };
    }
    case 'docker': {
      if (a[0] === 'ps') return { out: 'CONTAINER ID   IMAGE   COMMAND   STATUS   NAMES', note: L('To prywatny Docker Engine sandboxa. Kontenerów z hosta tu nie widać.', 'This is the sandbox\'s private Docker Engine. Host containers are not visible here.') };
      if (a[0] === 'run' || a[0] === 'pull' || a[0] === 'build') {
        const r = netAttempt(s, sb, 'registry-1.docker.io', 443, 'https');
        return {
          out: r.ok ? (a[0] === 'run' ? L('Hello from Docker!\n(uruchomione w prywatnym demonie Docker wewnątrz microVM)', 'Hello from Docker!\n(run by the private Docker daemon inside the microVM)') : 'Status: Downloaded newer image') : r.out,
          note: r.ok ? L('Agent może budować i uruchamiać kontenery bez dostępu do demona hosta.', 'The agent can build and run containers without access to the host daemon.') : r.note,
          error: !r.ok,
        };
      }
      return { out: '' };
    }
    case 'git': {
      if (a[0] === 'status') {
        if (sb.mode === 'mountless') return { out: 'fatal: not a git repository', error: true };
        return { out: `On branch main\nnothing to commit, working tree clean${sb.mode === 'clone' ? L('\n(prywatny klon wewnątrz sandboxa)', '\n(private clone inside the sandbox)') : ''}` };
      }
      if (a[0] === 'push') {
        const r = netAttempt(s, sb, 'github.com', 443, 'https');
        return { out: r.ok ? 'Everything up-to-date' : r.out, note: r.note, error: !r.ok };
      }
      return { out: '' };
    }
    case 'env':
    case 'printenv': {
      const lines = s.secrets.filter((x) => x.scope === 'global' || x.scope === sb.name).map((x) => `${x.service.toUpperCase()}_API_KEY=proxy-managed`);
      return { out: ['HOME=/home/agent', ...lines].join('\n'), note: lines.length ? L('W środowisku widać tylko sentinel "proxy-managed".', 'The environment shows only the sentinel "proxy-managed".') : undefined };
    }
    default:
      return { out: `${c}: command not found`, error: true };
  }
}

/* ------------------------------------------------------------------ */
/* Komendy sbx                                                         */
/* ------------------------------------------------------------------ */

const HELP = () => `Usage:  sbx COMMAND

${L('Docker Sandboxes: izolowane microVM dla agentów AI', 'Docker Sandboxes: isolated microVMs for AI agents')}

Commands:
  run        Create (if needed) and start an agent in a sandbox
  create     Create a sandbox without attaching
  ls         List sandboxes
  stop       Stop sandboxes (state is kept; resume with: sbx run --name NAME)
  rm         Remove sandboxes (deletes the VM and its contents)
  prune      Remove stopped sandboxes
  exec       Run a command inside a sandbox
  cp         Copy files between host and sandbox
  inspect    Show sandbox details
  policy     Manage network policy (init, allow, deny, ls, rm, log, reset)
  secret     Manage credentials (set, ls, rm)
  mcp        Manage MCP servers (add, ls, enable)
  settings   Get / set host settings
  diagnose   Check installation health
  daemon     Manage the sandbox daemon (logs, restart)
  reset      Stop all sandboxes and delete ALL sandbox data
  df         Show disk usage
  login      Sign in to Docker
  logout     Sign out (stops running local sandboxes)
  version    Show version

Global flags: --cloud, -D/--debug, --no-input

${L('(symulator: komendy powłoki: help, clear, pwd, cd, ls, cat, gh auth token, git remote -v)', '(simulator: shell commands: help, clear, pwd, cd, ls, cat, gh auth token, git remote -v)')}`;

function cmdRun(s: SimState, args: string[], env: Record<string, string>, create: boolean): CmdResult {
  requireDaemon(s);
  const p = parseArgs(
    args,
    ['--name', '--kit', '--page-size', '--skills', '-t', '--template', '-e', '--env', '-m', '--memory', '--cpus', '-p', '--publish', '-w', '--workdir', '--pull', '--mount', '--deny-network', '--allow-network', '--env-file'],
    ['--kit', '-e', '--env', '-p', '--publish', '--deny-network', '--allow-network'],
  );
  const name = str(p.flags['--name']);
  const existing = name ? s.sandboxes.find((x) => x.name === name) : undefined;

  if (!create && existing) {
    if (existing.status === 'running')
      return { out: `Attaching to ${existing.name} (${AGENT_LABELS[existing.agent] ?? existing.agent})...\n` + L('[symulator] sesja zakończona, sandbox nadal działa.', '[simulator] session ended, the sandbox is still running.') };
    existing.status = 'running';
    s.events.push({ type: 'resume', sandbox: existing.name });
    return {
      out: L(`Starting ${existing.name}... ✔\nAttaching to ${AGENT_LABELS[existing.agent] ?? existing.agent}\n[symulator] sesja zakończona, sandbox działa w tle.`, `Starting ${existing.name}... ✔\nAttaching to ${AGENT_LABELS[existing.agent] ?? existing.agent}\n[simulator] session ended, the sandbox keeps running in the background.`),
      note: L('Sandbox wznowiony z pełnym stanem (pakiety, obrazy, historia agenta). W sbx nie ma komendy "start". Wznawia się przez `sbx run --name`.', 'Sandbox resumed with its full state (packages, images, agent history). sbx has no "start" command. You resume with `sbx run --name`.'),
    };
  }
  if (existing && create) throw new SimError(`Error: sandbox "${existing.name}" already exists`);

  requireLogin(s);
  let agentArg = p.pos[0];
  if (!agentArg) {
    if (name) throw new SimError(`Error: sandbox "${name}" not found; specify an AGENT to create it`);
    throw new SimError('Error: requires AGENT (e.g. sbx run claude)', `Wbudowani agenci: ${BUILTIN_AGENTS.join(', ')}`);
  }
  const kits = arr(p.flags['--kit']);
  let agent = agentArg;
  if (isKitRef(agentArg)) {
    kits.unshift(agentArg);
    agent = base(agentArg.split(':')[0].replace(/-kit$/, ''));
  } else if (!BUILTIN_AGENTS.includes(agentArg)) {
    throw new SimError(`Error: unknown agent "${agentArg}"`, L(`Wbudowani agenci: ${BUILTIN_AGENTS.join(', ')}. Możesz też podać referencję do kitu.`, `Built-in agents: ${BUILTIN_AGENTS.join(', ')}. You can also pass a kit reference.`));
  }
  for (const k of kits)
    if (!kitAllowed(s, k))
      throw new SimError(
        `Error: kit source "${k}" is not in kit.allowedSources ${s.settings['kit.allowedSources']}`,
        L('Kity instalują narzędzia jako root, więc źródła są ograniczone allowlistą (domyślnie docker.io/). Dodaj źródło: sbx settings set kit.allowedSources \'["docker.io/","github.com/acme/"]\'', 'Kits install tools as root, so their sources are limited by an allowlist (docker.io/ by default). Add a source: sbx settings set kit.allowedSources \'["docker.io/","github.com/acme/"]\''),
      );

  const paths = p.pos.slice(1);
  let workspace: string | null = null;
  let mode: WorkspaceMode = 'mountless';
  if (paths.length || !create) {
    workspace = resolvePath(s, paths[0]?.split(':')[0] ?? '.');
    if (!s.hostDirs[workspace]) throw new SimError(`Error: workspace path ${workspace} does not exist`);
    const sensitive = [`${s.home}/.config/sandboxes`, `${s.home}/.local/state/sandboxes`, `${s.home}/.cache/sandboxes`];
    if (sensitive.some((x) => x.startsWith(workspace!) || workspace!.startsWith(x)))
      throw new SimError(
        `Error: workspace ${workspace} overlaps sbx config/state directories`,
        L('Workspace nachodzący na katalogi konfiguracji, stanu lub poświadczeń sbx jest odrzucany (nawet read-only).', 'A workspace overlapping sbx configuration, state or credential directories is rejected (even read-only).'),
      );
    mode = p.flags['--clone'] ? 'clone' : 'direct';
    if (mode === 'clone' && !Object.keys(s.hostDirs[workspace]).some((f) => f.startsWith('.git')))
      throw new SimError(`Error: --clone requires a Git repository: ${workspace}`);
  } else if (p.flags['--clone']) throw new SimError('Error: --clone requires a workspace PATH');

  const sbName = name ?? `${agent}-${workspace ? base(workspace) : base(s.cwd)}`;
  if (sbName === 'default') throw new SimError('Error: sandbox name "default" is reserved');
  if (sbName.length < 2 || sbName.length > 63) throw new SimError('Error: name must be 2–63 characters');
  const dup = s.sandboxes.find((x) => x.name === sbName);
  if (dup && !create) return cmdRun(s, ['--name', sbName], env, false);
  if (dup) throw new SimError(`Error: sandbox "${sbName}" already exists`);

  const pageSize = str(p.flags['--page-size']) ?? (s.arch === 'arm64' ? '16k' : '4k');
  if (!['4k', '16k', '64k'].includes(pageSize)) throw new SimError(`Error: invalid --page-size ${pageSize} (4k, 16k, 64k)`);
  const skills = (str(p.flags['--skills']) ?? s.settings['skills.defaultMode'] ?? 'readonly') as Sandbox['skills'];

  const notes: string[] = [];
  let pre = '';
  if (!s.policyPreset) {
    applyPreset(s, 'balanced');
    pre = L('? Choose a network policy preset: balanced (symulator wybrał automatycznie)\n', '? Choose a network policy preset: balanced (picked automatically by the simulator)\n');
    notes.push(L('Przy pierwszym uruchomieniu sbx pyta o preset polityki. Bez interakcji ustawisz go przez `sbx policy init balanced|deny-all|allow-all`.', 'On the first run sbx asks for a policy preset. Non-interactively you set it with `sbx policy init balanced|deny-all|allow-all`.'));
  }

  const sb: Sandbox = makeSandbox({
    name: sbName,
    agent,
    status: create ? 'stopped' : 'running',
    workspace,
    mode,
    pageSize,
    kits,
    skills,
    rootSize: env.DOCKER_SANDBOXES_ROOT_SIZE ?? '20g',
    createdAt: s.clock,
    files: mode === 'clone' && workspace ? { ...s.hostDirs[workspace] } : {},
    published: arr(p.flags['-p']).concat(arr(p.flags['--publish'])),
  });
  s.sandboxes.push(sb);
  for (const d of arr(p.flags['--deny-network']))
    s.rules.push({ id: `r${s.nextRuleId++}`, decision: 'deny', resource: d, scope: sbName, source: 'added' });
  if (mode === 'clone' && workspace) {
    s.hostRemotes[workspace] = [...(s.hostRemotes[workspace] ?? []), `sandbox-${sbName}`];
  }

  const lines = [
    pre + `✔ Created sandbox ${sbName}  (microVM: own kernel + private Docker Engine)`,
    mode === 'direct' ? `  workspace: ${workspace} → ${workspace} (rw, direct mount)` : '',
    mode === 'clone' ? `  workspace: ${workspace} → /run/sandbox/source (ro) + private clone at ${workspace}\n  added git remote "sandbox-${sbName}" to host repo` : '',
    mode === 'mountless' ? `  workspace: none (mountless) — workdir /home/agent/workspace` : '',
    kits.length ? `  kits: ${kits.join(', ')}` : '',
    env.DOCKER_SANDBOXES_ROOT_SIZE ? `  root filesystem: ${env.DOCKER_SANDBOXES_ROOT_SIZE}` : '',
    p.flags['--page-size'] ? `  page size: ${pageSize}` : '',
    `  skills: ${skills}`,
  ].filter(Boolean);
  if (create) {
    lines.push(`Sandbox created (not attached). Attach with: sbx run --name ${sbName}`);
    if (mode === 'mountless') notes.push(L('`sbx create` bez ścieżki tworzy sandbox BEZ zamontowanego katalogu hosta (mountless).', '`sbx create` without a path creates a sandbox WITHOUT a mounted host directory (mountless).'));
  } else {
    lines.push(`Starting ${AGENT_LABELS[agent] ?? agent}...`);
    if (p.flags['--rm']) {
      s.sandboxes = s.sandboxes.filter((x) => x !== sb);
      lines.push(L('[symulator] sesja zakończona, sandbox usunięty (--rm).', '[simulator] session ended, sandbox removed (--rm).'));
    } else lines.push(L('[symulator] sesja zakończona, sandbox działa w tle (sbx ls).', '[simulator] session ended, the sandbox keeps running in the background (sbx ls).'));
    if (!paths.length) notes.push(L('`sbx run` bez ścieżki montuje bieżący katalog (direct, read-write).', '`sbx run` without a path mounts the current directory (direct, read-write).'));
  }
  if (mode === 'direct') notes.push(L('Tryb direct: agent może czytać, zmieniać i usuwać pliki workspace, a zmiany od razu trafiają na hosta.', 'Direct mode: the agent can read, change and delete workspace files, and changes land on the host immediately.'));
  return { out: lines.join('\n'), note: notes.join(' ') || undefined };
}

function cmdPolicy(s: SimState, args: string[]): CmdResult {
  requireDaemon(s);
  const [sub, ...rest] = args;
  switch (sub) {
    case 'init': {
      const preset = rest[0] as Preset;
      if (!['allow-all', 'balanced', 'deny-all'].includes(preset))
        throw new SimError('Usage: sbx policy init allow-all|balanced|deny-all');
      if (s.policyPreset)
        throw new SimError(`Error: policy already initialized (${s.policyPreset})`, L('`policy init` to jednorazowa konfiguracja. Aby zacząć od nowa: `sbx policy reset`.', '`policy init` is a one-time setup. To start over: `sbx policy reset`.'));
      applyPreset(s, preset);
      return {
        out: `✔ Network policy initialized: ${preset}`,
        note: preset === 'allow-all' ? L('allow-all przepuszcza cały ruch wychodzący, czyli wyłącza ochronę sieciową. Używaj świadomie.', 'allow-all lets all outbound traffic through, i.e. it turns network protection off. Use it deliberately.') : undefined,
      };
    }
    case 'reset': {
      s.rules = [];
      s.policyPreset = null;
      return { out: '✔ Policy reset. Run sbx policy init to choose a preset.' };
    }
    case 'allow':
    case 'deny': {
      const p = parseArgs(rest, ['--sandbox', '--method', '--path', '--protocol', '--query'], ['--query']);
      if (p.pos[0] !== 'network') throw new SimError(`Usage: sbx policy ${sub} network [--sandbox SANDBOX] RESOURCES`);
      const resources = (p.pos[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!resources.length) throw new SimError(`Usage: sbx policy ${sub} network RESOURCES`);
      const scope = str(p.flags['--sandbox']) ?? 'global';
      if (scope !== 'global') findSb(s, scope);
      const added: string[] = [];
      for (const r of resources) {
        if (r === '*') throw new SimError('Error: bare "*" is not allowed; use "**" to match all hosts', L('Wzorce: example.com, *.example.com (jedna etykieta), **.example.com (dowolna głębokość), ** (wszystko).', 'Patterns: example.com, *.example.com (one label), **.example.com (any depth), ** (everything).'));
        const opposite = s.rules.find((x) => x.resource === r && x.scope === scope && x.decision !== sub);
        if (opposite) throw new SimError(`Error: a ${opposite.decision} rule for ${r} already exists in this scope (remove it first)`);
        if (s.rules.some((x) => x.resource === r && x.scope === scope && x.decision === sub)) continue;
        s.rules.push({ id: `r${s.nextRuleId++}`, decision: sub, resource: r, scope, source: 'added' });
        added.push(r);
      }
      if (!s.policyPreset) s.policyPreset = 'deny-all';
      const wide = resources.includes('**') && sub === 'allow';
      return {
        out: `✔ ${sub === 'allow' ? 'Allowed' : 'Denied'} ${added.join(', ') || '(no changes)'} (${scope === 'global' ? 'global' : `sandbox ${scope}`})`,
        note: wide ? L('Uwaga: "**" przepuszcza wszystkie hosty. Lepiej zezwalać na konkretne domeny (najmniejsze uprawnienia).', 'Careful: "**" lets all hosts through. Better to allow specific domains (least privilege).') : sub === 'deny' ? L('Deny zawsze wygrywa z allow.', 'Deny always beats allow.') : undefined,
      };
    }
    case 'ls': {
      const p = parseArgs(rest, ['--decision', '--type', '--format', '--source']);
      const sbFilter = p.pos[0];
      let rules = s.rules.filter((r) => !sbFilter || r.scope === 'global' || r.scope === sbFilter);
      const dec = str(p.flags['--decision']);
      if (dec) rules = rules.filter((r) => r.decision === dec);
      if (p.flags['-q']) return { out: rules.map((r) => r.id).join('\n') };
      if (!rules.length) return { out: `No rules.${s.policyPreset ? ` (preset: ${s.policyPreset})` : ' Policy not initialized.'}` };
      const wide = !!p.flags['--wide'];
      const rows = [[...(wide ? ['ID'] : []), 'DECISION', 'RESOURCE', 'SCOPE', 'CREATED VIA']];
      for (const r of rules) rows.push([...(wide ? [r.id] : []), r.decision, r.resource, r.scope, r.source]);
      return { out: table(rows), note: rules.some((r) => r.resource.includes('*') && r.decision === 'allow') ? L('Sprawdź wildcardy (np. *.googleapis.com). Dokumentacja zaleca przejrzeć je i przyciąć do potrzeb.', 'Check the wildcards (e.g. *.googleapis.com). The docs recommend reviewing them and trimming to what you need.') : undefined };
    }
    case 'rm': {
      const p = parseArgs(rest, ['--id', '--resource', '--sandbox', '--method', '--path', '--query']);
      if (p.pos[0] !== 'network') throw new SimError('Usage: sbx policy rm network [--id RULE_ID] [--resource RESOURCES] [--sandbox SANDBOX]');
      const id = str(p.flags['--id']);
      const res = str(p.flags['--resource'])?.split(',').map((x) => x.trim());
      if (!id && !res) throw new SimError('Error: specify --id or --resource', L('ID reguł pokaże `sbx policy ls --wide`.', '`sbx policy ls --wide` shows rule IDs.'));
      const scope = str(p.flags['--sandbox']) ?? 'global';
      const before = s.rules.length;
      s.rules = s.rules.filter((r) => !((!id || r.id === id) && (!res || res.includes(r.resource)) && (id ? true : r.scope === scope)));
      const n = before - s.rules.length;
      if (!n) throw new SimError('Error: no matching rule', L('Upewnij się, że podajesz ID reguły (nie nazwę). Zobacz `sbx policy ls --wide`.', 'Make sure you pass a rule ID (not a name). See `sbx policy ls --wide`.'));
      return { out: `✔ Removed ${n} rule(s)` };
    }
    case 'log': {
      const p = parseArgs(rest, ['--limit', '--type', '--format']);
      const logs = s.log.filter((l) => !p.pos[0] || l.sandbox === p.pos[0]);
      if (!logs.length) return { out: 'No network activity recorded.' };
      const rows = [['SANDBOX', 'HOST', 'DECISION', 'RULE', 'PROXY', 'COUNT']];
      for (const l of logs) rows.push([l.sandbox, `${l.host}:${l.port}`, l.decision, l.rule, l.proxy, String(l.count)]);
      return {
        out: table(rows),
        note: logs.some((l) => l.proxy === 'transparent')
          ? L('PROXY=transparent: ruch nie-HTTP (np. SSH) jest przekazywany przezroczyście. Działa polityka, ale nie ma wstrzykiwania poświadczeń.', 'PROXY=transparent: non-HTTP traffic (e.g. SSH) is forwarded transparently. The policy applies, but there is no credential injection.')
          : undefined,
      };
    }
    default:
      throw new SimError('Usage: sbx policy init|allow|deny|ls|rm|log|reset');
  }
}

function cmdSecret(s: SimState, args: string[]): CmdResult {
  requireDaemon(s);
  const [sub, ...rest] = args;
  const p = parseArgs(rest, ['--command', '-t', '--token', '--sandbox', '--ref', '--registry', '--refresh', '--username']);
  switch (sub) {
    case 'set': {
      const service = p.pos[0];
      if (!service) throw new SimError(L('Error: specify a SERVICE (symulator nie obsługuje interaktywnego wyboru)', 'Error: specify a SERVICE (the simulator has no interactive picker)'), L(`Usługi: ${SECRET_SERVICES.join(', ')}`, `Services: ${SECRET_SERVICES.join(', ')}`));
      if (!SECRET_SERVICES.includes(service)) throw new SimError(`Error: unknown service "${service}"`, L(`Usługi: ${SECRET_SERVICES.join(', ')}`, `Services: ${SECRET_SERVICES.join(', ')}`));
      const command = str(p.flags['--command']);
      const token = str(p.flags['-t']) ?? str(p.flags['--token']);
      if (command && token) throw new SimError('Error: --command cannot be combined with --token');
      const scope = str(p.flags['--sandbox']) ?? 'global';
      if (scope !== 'global') findSb(s, scope);
      s.secrets = s.secrets.filter((x) => !(x.service === service && x.scope === scope));
      s.secrets.push({ service, scope, via: command ? 'command' : token ? 'token' : 'prompt', command });
      const out = command
        ? `✔ Secret "${service}" stored as command reference (resolved on host, cached 55m)`
        : token
          ? `✔ Secret "${service}" stored`
          : `Enter secret for ${service}: ************\n✔ Secret "${service}" stored`;
      return {
        out: out + ` [${scope}]`,
        note: token
          ? L('Uwaga: --token zostawia wartość w historii powłoki. Bezpieczniej jest użyć interaktywnego promptu, stdin albo --command.', 'Careful: --token leaves the value in shell history. The interactive prompt, stdin or --command is safer.')
          : command
            ? L('Zapisano odwołanie do komendy, a nie wartość. Nie umieszczaj sekretów w treści komendy.', 'Stored a reference to a command, not the value. Don\'t put secrets in the command text.')
            : L('Sekret trafia do magazynu hosta (Keychain / Credential Manager / Secret Service) i nigdy do microVM.', 'The secret goes to the host store (Keychain / Credential Manager / Secret Service) and never into the microVM.'),
      };
    }
    case 'ls': {
      if (!s.secrets.length) return { out: 'No secrets.' };
      const rows = [['SERVICE', 'SCOPE', 'SOURCE']];
      for (const x of s.secrets) rows.push([x.service, x.scope, x.via === 'command' ? `command: ${x.command}` : x.via]);
      return { out: table(rows) };
    }
    case 'rm': {
      if (p.flags['--all']) {
        s.secrets = [];
        return { out: '✔ Removed all secrets' };
      }
      const service = p.pos[0];
      const scope = str(p.flags['--sandbox']) ?? 'global';
      const before = s.secrets.length;
      s.secrets = s.secrets.filter((x) => !(x.service === service && x.scope === scope));
      if (before === s.secrets.length) throw new SimError(`Error: secret "${service}" not found`);
      return { out: `✔ Removed secret ${service}` };
    }
    default:
      throw new SimError('Usage: sbx secret set|ls|rm');
  }
}

function cmdSbx(s: SimState, args: string[], env: Record<string, string>): CmdResult {
  // flagi globalne
  while (args[0] && ['-D', '--debug', '--no-input', '--cloud'].includes(args[0])) {
    if (args[0] === '--cloud') return { out: L('Cloud sandboxes: niedostępne w symulatorze.', 'Cloud sandboxes: not available in the simulator.'), note: L('--cloud kieruje komendę do Cloud Sandboxes API (zdalne microVM, płatne za czas). Działa tylko z częścią komend.', '--cloud sends the command to the Cloud Sandboxes API (remote microVMs, billed by time). Works with only some commands.') };
    args = args.slice(1);
  }
  const [cmd, ...rest] = args;
  s.events.push({ type: 'cmd', name: cmd ?? '', raw: args.join(' ') });
  switch (cmd) {
    case undefined:
      return { out: L('[symulator] Bez argumentów `sbx` otwiera interaktywny dashboard (TUI). Tu użyj `sbx ls` lub `sbx --help`.', '[simulator] Without arguments `sbx` opens an interactive dashboard (TUI). Here, use `sbx ls` or `sbx --help`.') };
    case '--help':
    case '-h':
    case 'help':
      return { out: HELP() };
    case 'version':
    case '--version':
      return { out: L('sbx version 0.53.0 (symulator)', 'sbx version 0.53.0 (simulator)') };
    case 'login':
      s.loggedIn = true;
      return { out: 'Opening browser for Docker sign-in... ✔ Signed in as dev' };
    case 'logout': {
      const n = s.sandboxes.filter((x) => x.status === 'running');
      n.forEach((x) => (x.status = 'stopped'));
      s.loggedIn = false;
      return { out: `✔ Signed out${n.length ? `; stopped ${n.length} running sandbox(es)` : ''}`, note: L('Wylogowanie zatrzymuje działające lokalne sandboxy.', 'Signing out stops running local sandboxes.') };
    }
    case 'ls': {
      requireDaemon(s);
      const p = parseArgs(rest, ['--format']);
      if (p.flags['-q'] || p.flags['--quiet']) return { out: s.sandboxes.map((x) => x.name).join('\n') };
      if (p.flags['--json']) return { out: JSON.stringify(s.sandboxes.map(({ files: _f, ...x }) => x), null, 2) };
      if (!s.sandboxes.length) return { out: L('SANDBOX  AGENT  STATUS  PORTS  WORKSPACE  CREATED\n(brak sandboxów — utwórz: sbx run claude)', 'SANDBOX  AGENT  STATUS  PORTS  WORKSPACE  CREATED\n(no sandboxes — create one: sbx run claude)') };
      const rows = [['SANDBOX', 'AGENT', 'STATUS', 'PORTS', 'WORKSPACE', 'CREATED']];
      for (const x of s.sandboxes)
        rows.push([x.name, x.agent, x.status === 'running' ? '● running' : '○ stopped', x.published.join(',') || '-', x.workspace ? `${x.workspace.replace(s.home, '~')}${x.mode === 'clone' ? ' (clone)' : ''}` : '(none)', `${Math.max(1, s.clock - x.createdAt)}m`]);
      return { out: table(rows) };
    }
    case 'run':
      return cmdRun(s, rest, env, false);
    case 'create':
      return cmdRun(s, rest, env, true);
    case 'start':
      throw new SimError('Error: unknown command "start" for "sbx"', L('W sbx nie ma `start`. Zatrzymany sandbox wznawiasz przez `sbx run --name NAZWA`. `sbx exec` także uruchamia zatrzymany sandbox.', 'sbx has no `start`. Resume a stopped sandbox with `sbx run --name NAME`. `sbx exec` also starts a stopped sandbox.'));
    case 'stop': {
      requireDaemon(s);
      const p = parseArgs(rest);
      if (!p.pos.length) throw new SimError('Usage: sbx stop SANDBOX...');
      for (const n of p.pos) {
        findSb(s, n).status = 'stopped';
        s.events.push({ type: 'stop', sandbox: n });
      }
      return { out: p.pos.map((n) => `✔ Stopped ${n}`).join('\n'), note: L('Stop zachowuje VM i jej stan: pakiety, obrazy, historię agenta i pliki.', 'Stop keeps the VM and its state: packages, images, agent history and files.') };
    }
    case 'rm': {
      requireDaemon(s);
      const p = parseArgs(rest, ['--format']);
      const names = p.flags['--all'] ? s.sandboxes.map((x) => x.name) : p.pos;
      if (!names.length) throw new SimError('Usage: sbx rm [SANDBOX...] [--all] [-f]');
      const out: string[] = [];
      for (const n of names) {
        const sb = findSb(s, n);
        if (!p.flags['-f'] && !p.flags['--force']) out.push(L(`? Remove sandbox ${n}? This cannot be undone. [y/N] y   (symulator potwierdził)`, `? Remove sandbox ${n}? This cannot be undone. [y/N] y   (confirmed by the simulator)`));
        s.sandboxes = s.sandboxes.filter((x) => x !== sb);
        s.rules = s.rules.filter((r) => r.scope !== n);
        s.secrets = s.secrets.filter((x) => x.scope !== n);
        if (sb.mode === 'clone' && sb.workspace) s.hostRemotes[sb.workspace] = (s.hostRemotes[sb.workspace] ?? []).filter((r) => r !== `sandbox-${n}`);
        s.events.push({ type: 'rm', sandbox: n });
        out.push(`✔ Removed ${n}`);
      }
      return { out: out.join('\n'), note: L('rm usuwa VM z całą zawartością oraz sekrety o zasięgu sandboxa. Pliki w katalogu hosta (direct mount) zostają.', 'rm deletes the VM with all its contents and the sandbox-scoped secrets. Files in the host directory (direct mount) stay.') };
    }
    case 'prune': {
      requireDaemon(s);
      const p = parseArgs(rest, ['--filter']);
      const stopped = s.sandboxes.filter((x) => x.status === 'stopped');
      if (p.flags['--dry-run']) return { out: stopped.length ? `Would remove: ${stopped.map((x) => x.name).join(', ')}` : 'Nothing to prune.' };
      s.sandboxes = s.sandboxes.filter((x) => x.status !== 'stopped');
      stopped.forEach((x) => s.events.push({ type: 'rm', sandbox: x.name }));
      return { out: stopped.length ? `✔ Removed ${stopped.map((x) => x.name).join(', ')}` : 'Nothing to prune.', note: L('prune usuwa tylko ZATRZYMANE sandboxy.', 'prune removes only STOPPED sandboxes.') };
    }
    case 'exec': {
      requireDaemon(s);
      const p = parseArgs(rest, ['-u', '--user', '-e', '--env', '-w', '--workdir'], ['-e', '--env'], 1);
      const name = p.pos[0];
      if (!name) throw new SimError('Usage: sbx exec [flags] SANDBOX COMMAND [ARG...]');
      const sb = findSb(s, name);
      let pre = '';
      if (sb.status === 'stopped') {
        sb.status = 'running';
        pre = `(starting ${name}...)\n`;
      }
      const cmd = p.rest[0] === '--' ? p.rest.slice(1) : p.rest;
      const r = execInside(s, sb, cmd, str(p.flags['-u']) ?? str(p.flags['--user']) ?? 'agent');
      return { ...r, out: pre + r.out };
    }
    case 'cp': {
      requireDaemon(s);
      const [src, dst] = rest;
      if (!src || !dst) throw new SimError('Usage: sbx cp SRC DST  (SANDBOX:PATH po jednej stronie)');
      const fromSb = src.includes(':') && !src.startsWith('/') && !src.startsWith('.');
      const [sbPart, path] = (fromSb ? src : dst).split(':');
      const sb = findSb(s, sbPart);
      const files = workspaceFiles(s, sb);
      const fname = base(fromSb ? path : src);
      if (fromSb) {
        const dir = resolvePath(s, dst === '.' ? '.' : dst);
        (s.hostDirs[dir] ??= {})[fname] = files[base(path)] ?? '';
      } else files[fname] = s.hostDirs[s.cwd]?.[fname] ?? '';
      return { out: `✔ Copied ${src} → ${dst}` };
    }
    case 'inspect': {
      requireDaemon(s);
      const { files: _f, ...sb } = findSb(s, rest[0] ?? '');
      return { out: JSON.stringify({ ...sb, isolation: 'microVM', dockerEngine: 'private', workdir: sandboxWorkdir(sb as Sandbox) }, null, 2) };
    }
    case 'policy':
      return cmdPolicy(s, rest);
    case 'secret':
      return cmdSecret(s, rest);
    case 'settings': {
      const [sub, key, ...val] = rest;
      if (sub === 'get') return { out: key ? (s.settings[key] ?? '(unset)') : Object.entries(s.settings).map(([k, v]) => `${k}=${v}`).join('\n') };
      if (sub === 'set' && key) {
        s.settings[key] = val.join(' ');
        return { out: `✔ ${key}=${s.settings[key]}`, note: key === 'telemetry.disabled' ? L('Zmiana zadziała po `sbx daemon restart`.', 'The change takes effect after `sbx daemon restart`.') : undefined };
      }
      if (sub === 'ls' || !sub) return { out: Object.entries(s.settings).map(([k, v]) => `${k}=${v}`).join('\n') };
      throw new SimError('Usage: sbx settings get|set KEY [VALUE]');
    }
    case 'mcp': {
      requireDaemon(s);
      const [sub, ...r] = rest;
      const p = parseArgs(r, ['--url', '--sandbox', '--command']);
      if (sub === 'add') {
        const url = str(p.flags['--url']);
        if (!p.pos[0]) throw new SimError('Usage: sbx mcp add NAME --url URL');
        s.mcp.push({ name: p.pos[0], url: url ?? '(local stdio)', enabledFor: [] });
        return {
          out: `✔ Added MCP server ${p.pos[0]}`,
          note: url ? L('Agent łączy się z jednym punktem: MCP gateway na hoście.', 'The agent connects to a single endpoint: the MCP gateway on the host.') : L('Lokalny serwer stdio działa NA HOŚCIE z uprawnieniami hosta, bez izolacji sandboxa. Traktuj go jako zaufany kod.', 'A local stdio server runs ON THE HOST with host privileges, without sandbox isolation. Treat it as trusted code.'),
        };
      }
      if (sub === 'ls') return { out: s.mcp.length ? table([['NAME', 'URL', 'ENABLED FOR'], ...s.mcp.map((m) => [m.name, m.url, m.enabledFor.join(',') || '-'])]) : 'No MCP servers.' };
      if (sub === 'enable') {
        const m = s.mcp.find((x) => x.name === p.pos[0]);
        if (!m) throw new SimError(`Error: MCP server "${p.pos[0]}" not found`);
        const sbn = str(p.flags['--sandbox']);
        if (!sbn) throw new SimError('Error: --sandbox is required');
        findSb(s, sbn);
        m.enabledFor.push(sbn);
        return { out: `✔ Enabled ${m.name} for ${sbn}` };
      }
      throw new SimError('Usage: sbx mcp add|ls|enable');
    }
    case 'diagnose': {
      s.events.push({ type: 'diagnose' });
      const lines = [
        `✔ hypervisor: ${s.hostOs === 'linux' ? 'KVM available (user in kvm group)' : s.hostOs === 'windows' ? 'Windows Hypervisor Platform enabled' : 'Apple Virtualization'}`,
        s.daemonOk ? '✔ daemon: running' : '✗ daemon: not responding (watchdog timeout)',
        `✔ storage: ok`,
        s.loggedIn ? '✔ auth: signed in' : '✗ auth: not signed in',
        s.arch === 'arm64' ? 'ℹ page size: host uses 16k pages; some build tools need --page-size 4k' : '',
      ].filter(Boolean);
      return { out: lines.join('\n'), note: !s.daemonOk ? L('Najpierw `sbx daemon restart`, bo nie usuwa danych. `sbx reset` kasuje wszystko.', 'First `sbx daemon restart`, because it doesn\'t delete data. `sbx reset` wipes everything.') : undefined };
    }
    case 'daemon': {
      if (rest[0] === 'restart') {
        s.daemonOk = true;
        s.events.push({ type: 'daemon-restart' });
        return { out: '✔ Daemon restarted (sandbox data preserved)' };
      }
      if (rest[0] === 'logs')
        return {
          out: s.daemonOk
            ? 'INFO sandboxd started\nINFO proxy listening\nINFO vm manager ready'
            : 'INFO sandboxd started\nWARN vm manager: health check failed\nERROR watchdog: vm manager not responding (deadline exceeded)',
        };
      throw new SimError('Usage: sbx daemon logs|restart');
    }
    case 'reset': {
      const p = parseArgs(rest);
      const keep = !!p.flags['--preserve-secrets'];
      s.sandboxes = [];
      s.rules = [];
      s.policyPreset = null;
      s.log = [];
      if (!keep) s.secrets = [];
      s.daemonOk = true;
      s.events.push({ type: 'reset' });
      return {
        out: `✔ Reset complete: all sandboxes stopped and deleted${keep ? ' (secrets preserved)' : ', secrets deleted'}`,
        note: L('reset to ostateczność: usuwa WSZYSTKIE sandboxy i ich dane. Przy zawieszonym demonie najpierw spróbuj `sbx daemon restart`.', 'reset is the last resort: it deletes ALL sandboxes and their data. When the daemon hangs, try `sbx daemon restart` first.'),
      };
    }
    case 'df':
      requireDaemon(s);
      return { out: table([['SANDBOX', 'ROOT', 'DOCKER'], ...s.sandboxes.map((x) => [x.name, `1.2G / ${x.rootSize}`, '0.4G / 10g'])]) };
    case 'template':
      return { out: rest[0] === 'prune' ? (rest.includes('--dry-run') ? 'Would remove 2 unused images (1.8 GB)' : '✔ Removed 2 unused images') : 'Usage: sbx template prune [--dry-run] [--all]' };
    default:
      throw new SimError(`Error: unknown command "${cmd}" for "sbx"`, L('Wpisz `sbx --help`, aby zobaczyć komendy.', 'Type `sbx --help` to see the commands.'));
  }
}

/* ------------------------------------------------------------------ */
/* Punkt wejścia: jedna linia terminala                                 */
/* ------------------------------------------------------------------ */

export function execute(s: SimState, line: string): CmdResult {
  s.clock++;
  try {
    let tokens = tokenize(line.trim());
    if (!tokens.length) return { out: '' };
    const env: Record<string, string> = {};
    while (tokens[0] && /^[A-Z_][A-Z0-9_]*=/.test(tokens[0])) {
      const [k, ...v] = tokens[0].split('=');
      env[k] = v.join('=');
      tokens = tokens.slice(1);
    }
    const [c, ...a] = tokens;
    if (c !== 'sbx') s.events.push({ type: 'host', raw: tokens.join(' ') });
    switch (c) {
      case 'sbx':
        return cmdSbx(s, a, env);
      case 'docker':
        if (a[0] === 'sandbox')
          return { out: '', note: L('Docker Sandboxes ma własne CLI `sbx`. Zamiast `docker sandbox ...` wpisz `sbx ...`.', 'Docker Sandboxes has its own CLI, `sbx`. Instead of `docker sandbox ...` type `sbx ...`.'), error: true };
        return { out: L('(docker na hoście nie jest potrzebny do sbx; sandboxy mają własny, prywatny Docker Engine)', '(docker on the host is not needed for sbx; sandboxes have their own private Docker Engine)') };
      case 'clear':
        return { out: '', clear: true };
      case 'help':
        return { out: L('Komendy: sbx ... (sbx --help), pwd, cd, ls, cat, gh auth token, git remote -v, clear.\nPodpowiedzi do misji znajdziesz pod przyciskiem „Podpowiedź”.', 'Commands: sbx ... (sbx --help), pwd, cd, ls, cat, gh auth token, git remote -v, clear.\nMission hints are behind the "Hint" button.') };
      case 'pwd':
        return { out: s.cwd };
      case 'cd': {
        const t = resolvePath(s, a[0] ?? '~');
        if (!s.hostDirs[t]) throw new SimError(`cd: ${a[0]}: No such file or directory`);
        s.cwd = t;
        return { out: '' };
      }
      case 'ls': {
        const t = resolvePath(s, a.filter((x) => !x.startsWith('-'))[0] ?? '.');
        const subdirs = Object.keys(s.hostDirs).filter((d) => d.startsWith(t + '/') && !d.slice(t.length + 1).includes('/')).map((d) => base(d) + '/');
        const files = Object.keys(s.hostDirs[t] ?? {}).filter((f) => a.some((x) => x.includes('a')) || !f.startsWith('.')).map((f) => f.split('/')[0]);
        return { out: [...new Set([...subdirs, ...files])].join('  ') };
      }
      case 'cat': {
        const f = resolvePath(s, a[0] ?? '');
        const dir = Object.keys(s.hostDirs)
          .filter((d) => f.startsWith(d + '/'))
          .sort((x, y) => y.length - x.length)[0];
        const v = dir ? s.hostDirs[dir][f.slice(dir.length + 1)] : undefined;
        if (v === undefined) throw new SimError(`cat: ${a[0]}: No such file or directory`);
        return { out: v };
      }
      case 'gh':
        if (a[0] === 'auth' && a[1] === 'token') return { out: 'gho_****************************' };
        return { out: '' };
      case 'git':
        if (a[0] === 'remote') return { out: ['origin', ...(s.hostRemotes[s.cwd] ?? [])].join('\n') };
        return { out: '' };
      case 'curl':
        return { out: L('HTTP/2 200  (host: zwykły dostęp do sieci, bez polityk sandboxa)', 'HTTP/2 200  (host: plain network access, no sandbox policies)'), note: L('To komenda na HOŚCIE. Aby testować sieć sandboxa: sbx exec NAZWA curl https://...', 'This is a command on the HOST. To test the sandbox network: sbx exec NAME curl https://...') };
      case 'echo':
        return { out: a.join(' ') };
      default:
        throw new SimError(`${c}: command not found`, L('Wpisz `help` albo `sbx --help`.', 'Type `help` or `sbx --help`.'));
    }
  } catch (e) {
    if (e instanceof SimError) return { out: e.message, note: e.note, error: true };
    throw e;
  }
}

export function cloneState(s: SimState): SimState {
  return deepClone(s);
}

export type { Rule };
