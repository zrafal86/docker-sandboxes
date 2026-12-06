import type { Decision, Preset, ProxyKind, Rule, SimState } from './types';

/**
 * Uproszczona lista hostów presetu "balanced". Prawdziwy preset obejmuje typowy ruch
 * deweloperski (usługi AI, rejestry pakietów), a lista jest szersza. Zawiera m.in. wildcardy,
 * np. *.googleapis.com, które dokumentacja security zaleca przejrzeć.
 */
export const BALANCED_HOSTS = [
  'api.anthropic.com',
  'api.openai.com',
  '*.googleapis.com',
  'registry.npmjs.org',
  'pypi.org',
  'files.pythonhosted.org',
  'proxy.golang.org',
  'github.com',
  'api.github.com',
  '*.githubusercontent.com',
  'registry-1.docker.io',
  'auth.docker.io',
];

export function presetRules(preset: Preset, startId: number): Rule[] {
  const mk = (resource: string, i: number): Rule => ({
    id: `r${startId + i}`,
    decision: 'allow',
    resource,
    scope: 'global',
    source: 'default',
  });
  if (preset === 'allow-all') return [mk('**', 0)];
  if (preset === 'balanced') return BALANCED_HOSTS.map(mk);
  return [];
}

/** Zamienia wzorzec hosta (glob) na RegExp. `*` = jedna etykieta, `**` = dowolnie wiele. */
export function globToRegex(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      // "**." na początku = dowolna liczba subdomen (min. 1); samo "**" = wszystko
      if (glob[i + 2] === '.') {
        re += '(?:[^.]+\\.)+';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') re += '[^.]*';
    else if (c === '?') re += '[^.]';
    else if (c === '[') {
      const end = glob.indexOf(']', i);
      let cls = glob.slice(i + 1, end);
      if (cls.startsWith('!')) cls = '^' + cls.slice(1);
      re += `[${cls}]`;
      i = end;
    } else re += c.replace(/[.+^${}()|\\/]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, 'i');
}

export function splitHostPort(resource: string): { host: string; port: number | null } {
  const m = resource.match(/^(.*?):(\d+)$/);
  if (m && !resource.startsWith('[')) return { host: m[1], port: Number(m[2]) };
  const v6 = resource.match(/^\[(.*)\]:(\d+)$/);
  if (v6) return { host: v6[1], port: Number(v6[2]) };
  return { host: resource, port: null };
}

export function ruleMatches(rule: Rule, host: string, port: number): boolean {
  const { host: pat, port: rp } = splitHostPort(rule.resource);
  if (rp !== null && rp !== port) return false;
  return globToRegex(pat).test(host);
}

export interface NetVerdict {
  decision: Decision;
  rule: string;
}

/** Deny zawsze wygrywa z allow; brak dopasowania = deny (deny-by-default). */
export function evaluate(state: SimState, sandbox: string, host: string, port: number): NetVerdict {
  const applicable = state.rules.filter((r) => r.scope === 'global' || r.scope === sandbox);
  const deny = applicable.find((r) => r.decision === 'deny' && ruleMatches(r, host, port));
  if (deny) return { decision: 'deny', rule: `deny ${deny.resource}` };
  const allow = applicable.find((r) => r.decision === 'allow' && ruleMatches(r, host, port));
  if (allow) return { decision: 'allow', rule: `allow ${allow.resource}` };
  return { decision: 'deny', rule: '(default deny)' };
}

export function proxyKindFor(port: number, scheme: string): ProxyKind {
  return scheme === 'http' || scheme === 'https' || port === 80 || port === 443 ? 'forward' : 'transparent';
}

/** Mapowanie hostów API na usługi z magazynu sekretów (proxy wstrzykuje nagłówek). */
export const SERVICE_HOSTS: Record<string, string> = {
  'api.github.com': 'github',
  'api.anthropic.com': 'anthropic',
  'api.openai.com': 'openai',
  'generativelanguage.googleapis.com': 'google',
  'api.mistral.ai': 'mistral',
  'api.groq.com': 'groq',
};

/** Localhost hosta nie jest osiągalny z wnętrza microVM (to inna maszyna!). */
export function isHostLocal(host: string): boolean {
  return host === 'localhost' || /^127\./.test(host) || host === '::1';
}
