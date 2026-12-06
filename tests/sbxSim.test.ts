import { describe, expect, it } from 'vitest';
import { createState, execute, makeSandbox, tokenize } from '../src/engine/sbxSim';
import { globToRegex } from '../src/engine/network';

const run = (s: ReturnType<typeof createState>, ...lines: string[]) => lines.map((l) => execute(s, l));

describe('tokenize', () => {
  it('handles quotes', () => {
    expect(tokenize(`sbx secret set github --command 'gh auth token'`)).toEqual(['sbx', 'secret', 'set', 'github', '--command', 'gh auth token']);
  });
});

describe('lifecycle', () => {
  it('run → ls → stop keeps state → run --name resumes → rm deletes', () => {
    const s = createState();
    run(s, 'cd ~/my-project', 'sbx run --name demo claude');
    expect(s.sandboxes[0]).toMatchObject({ name: 'demo', status: 'running', mode: 'direct', workspace: '/home/dev/my-project' });
    expect(execute(s, 'sbx ls').out).toContain('demo');
    execute(s, 'sbx stop demo');
    expect(s.sandboxes[0].status).toBe('stopped');
    expect(execute(s, 'sbx start demo').error).toBe(true);
    execute(s, 'sbx run --name demo');
    expect(s.sandboxes[0].status).toBe('running');
    execute(s, 'sbx rm demo');
    expect(s.sandboxes).toHaveLength(0);
  });

  it('default name is <agent>-<workdir>', () => {
    const s = createState();
    execute(s, 'sbx run claude ~/my-project');
    expect(s.sandboxes[0].name).toBe('claude-my-project');
  });

  it('create without path is mountless', () => {
    const s = createState();
    execute(s, 'sbx create --name scratch shell');
    expect(s.sandboxes[0]).toMatchObject({ mode: 'mountless', workspace: null, status: 'stopped' });
  });

  it('--clone adds sandbox remote and rm removes it', () => {
    const s = createState();
    execute(s, 'sbx run --clone --name rev claude ~/my-project');
    expect(s.sandboxes[0].mode).toBe('clone');
    expect(s.hostRemotes['/home/dev/my-project']).toContain('sandbox-rev');
    execute(s, 'sbx rm -f rev');
    expect(s.hostRemotes['/home/dev/my-project']).not.toContain('sandbox-rev');
  });

  it('requires login', () => {
    const s = createState({ loggedIn: false });
    expect(execute(s, 'sbx run claude').error).toBe(true);
  });

  it('rejects workspace overlapping sbx state', () => {
    const s = createState();
    expect(execute(s, 'sbx run claude ~/.config/sandboxes').error).toBe(true);
  });

  it('prune removes only stopped', () => {
    const s = createState({ sandboxes: [makeSandbox({ name: 'a' }), makeSandbox({ name: 'b', status: 'stopped' })] });
    execute(s, 'sbx prune -f');
    expect(s.sandboxes.map((x) => x.name)).toEqual(['a']);
  });
});

describe('network policy', () => {
  it('glob patterns', () => {
    expect(globToRegex('*.example.com').test('api.example.com')).toBe(true);
    expect(globToRegex('*.example.com').test('a.b.example.com')).toBe(false);
    expect(globToRegex('**.example.com').test('a.b.example.com')).toBe(true);
    expect(globToRegex('api[!1].example.com').test('api1.example.com')).toBe(false);
    expect(globToRegex('**').test('anything.io')).toBe(true);
  });

  it('deny-all then allow changes exec curl result', () => {
    const s = createState({ sandboxes: [makeSandbox({ name: 'web' })] });
    execute(s, 'sbx policy init deny-all');
    expect(execute(s, 'sbx exec web curl https://registry.npmjs.org').error).toBe(true);
    execute(s, 'sbx policy allow network registry.npmjs.org');
    expect(execute(s, 'sbx exec web curl https://registry.npmjs.org').error).toBeFalsy();
    expect(execute(s, 'sbx exec web curl https://evil.example').error).toBe(true);
  });

  it('deny wins over allow, bare * rejected, init only once', () => {
    const s = createState({ sandboxes: [makeSandbox({ name: 'web' })] });
    execute(s, 'sbx policy init balanced');
    expect(execute(s, 'sbx policy init deny-all').error).toBe(true);
    execute(s, 'sbx policy deny network --sandbox web github.com');
    expect(execute(s, 'sbx exec web curl https://github.com').error).toBe(true);
    expect(execute(s, 'sbx policy allow network "*"').error).toBe(true);
  });

  it('localhost refused, ICMP blocked, ssh is transparent', () => {
    const s = createState({ sandboxes: [makeSandbox({ name: 'x' })] });
    execute(s, 'sbx policy init allow-all');
    expect(execute(s, 'sbx exec x curl http://localhost:3000').error).toBe(true);
    expect(execute(s, 'sbx exec x ping 8.8.8.8').error).toBe(true);
    execute(s, 'sbx exec x ssh -T git@github.com');
    expect(s.log.find((l) => l.port === 22)?.proxy).toBe('transparent');
  });

  it('policy rm by resource', () => {
    const s = createState();
    execute(s, 'sbx policy init balanced');
    execute(s, 'sbx policy rm network --resource "*.googleapis.com"');
    expect(s.rules.some((r) => r.resource === '*.googleapis.com')).toBe(false);
  });
});

describe('credentials', () => {
  it('injects only over https when secret exists', () => {
    const s = createState({ sandboxes: [makeSandbox({ name: 'dev' })] });
    execute(s, 'sbx policy init balanced');
    execute(s, `sbx secret set github --command 'gh auth token'`);
    const r = execute(s, 'sbx exec dev curl https://api.github.com/user');
    expect(r.out).toContain('proxy-managed');
    expect(s.events.some((e) => e.type === 'net' && e.injected === 'github')).toBe(true);
    expect(execute(s, 'sbx exec dev echo $GITHUB_TOKEN').out).toBe('proxy-managed');
  });
});

describe('troubleshooting', () => {
  it('daemon down blocks commands until restart', () => {
    const s = createState({ daemonOk: false, sandboxes: [makeSandbox({ name: 'a' })] });
    expect(execute(s, 'sbx ls').error).toBe(true);
    execute(s, 'sbx daemon restart');
    expect(execute(s, 'sbx ls').out).toContain('a');
  });

  it('page size affects build', () => {
    const s = createState({ arch: 'arm64' });
    execute(s, 'sbx create --name b1 claude ~/my-project');
    expect(execute(s, 'sbx exec b1 npm run build').error).toBe(true);
    execute(s, 'sbx create --name b2 --page-size 4k claude ~/my-project');
    expect(execute(s, 'sbx exec b2 npm run build').error).toBeFalsy();
  });

  it('kit allowlist', () => {
    const s = createState();
    expect(execute(s, 'sbx create --name lint claude --kit git+https://github.com/acme/kits.git#dir=lint').error).toBe(true);
    execute(s, `sbx settings set kit.allowedSources '["docker.io/","github.com/acme/"]'`);
    expect(execute(s, 'sbx create --name lint claude --kit git+https://github.com/acme/kits.git#dir=lint').error).toBeFalsy();
  });

  it('env var prefix sets root size', () => {
    const s = createState();
    execute(s, 'DOCKER_SANDBOXES_ROOT_SIZE=40g sbx create --name big claude ~/my-project');
    expect(s.sandboxes[0].rootSize).toBe('40g');
  });
});
