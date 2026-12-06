import type { MissionText } from '../types';

/**
 * English texts for missions. The logic (setup, checks, solution) lives once in ../missions.ts;
 * here are only the texts, in the same order as the objectives there (checked by tests).
 */
export const missionTexts: Record<string, MissionText> = {
  m1: {
    title: 'First contact with sbx',
    story: 'Your team wants to give AI agents more freedom, but safely. You have a fresh `sbx` install. Look around: check the version, sign in and see the list of sandboxes.',
    objectives: ['Check the CLI version (`sbx version`)', 'Sign in to Docker', 'List the sandboxes'],
    hints: [
      'All commands start with `sbx`, not `docker sandbox`.',
      'Signing in opens the browser (OAuth): `sbx login`.',
      'Solution: `sbx version`, `sbx login`, `sbx ls`.',
    ],
    debrief: 'sbx is a standalone CLI that doesn\'t need Docker Desktop. Without arguments, `sbx` opens an interactive dashboard (TUI).',
  },
  m2: {
    title: 'Sandbox lifecycle',
    story: 'Run the Claude agent in a sandbox named `demo` for the `~/my-project` project. Stop the sandbox before your coffee break, and resume it afterwards without losing state.',
    objectives: [
      'Create and start sandbox `demo` (agent claude, workspace ~/my-project)',
      'Stop `demo`',
      'Resume `demo` (remember: there is no `sbx start`)',
    ],
    hints: [
      'Set the name with `--name`, and give the workspace path after the agent name.',
      '`sbx stop demo` keeps the state. Resuming uses the same command as starting the agent.',
      'Solution: `sbx run --name demo claude ~/my-project`, `sbx stop demo`, `sbx run --name demo`.',
    ],
    debrief: '`stop` keeps the VM with packages, images and agent history. `sbx run --name` resumes the sandbox. Only `sbx rm` deletes everything.',
  },
  m3: {
    title: 'Three workspace modes',
    story: 'You want the agent to refactor `~/big-repo`, but without risking your working copy. You\'ll review the commits later. For experiments you also need a separate `scratch` sandbox (agent `shell`) with no access to host files at all.',
    objectives: [
      'Sandbox `refactor` in clone mode for ~/big-repo',
      'Sandbox `scratch` (agent shell) with no host mount',
      'From inside `refactor`, check where the original lives (ls /run/sandbox/source)',
    ],
    hints: [
      'Clone mode is turned on by a flag when the sandbox is created. Mountless happens when `sbx create` gets only an agent, no path.',
      '`sbx run --clone --name refactor claude ~/big-repo` and `sbx create --name scratch shell`.',
      'Finally: `sbx exec refactor ls /run/sandbox/source`.',
    ],
    debrief: 'In clone mode the original is read-only and the agent commits in a private clone. A `sandbox-refactor` remote appears on the host (check: `cd ~/big-repo` and `git remote`). Mountless is `create` without a path.',
  },
  m4: {
    title: 'Least privilege on the network',
    story: 'Sandbox `web` has no network policy yet. The security team requires everything to be blocked, with the agent allowed only to download npm packages. Set up the policy and prove it works.',
    objectives: [
      'Initialize the policy with the preset that blocks everything',
      'Allow only registry.npmjs.org (no "**")',
      'Prove it: `npm install` / curl to the registry works in `web`',
      'Prove it: another host (e.g. https://example.com) is blocked',
    ],
    hints: [
      'The presets are allow-all, balanced and deny-all. `sbx policy init` sets them.',
      '`sbx policy init deny-all`, then `sbx policy allow network registry.npmjs.org`.',
      'Test: `sbx exec web npm install`, then `sbx exec web curl https://example.com`.',
    ],
    debrief: 'Deny-by-default plus one precise rule. `sbx policy log` shows what got through and what was blocked.',
  },
  m5: {
    title: 'A secret that never enters the VM',
    story: 'The agent in sandbox `dev` must call the GitHub API. You don\'t want to paste the token into the shell (history!). You have `gh` signed in on the host. Configure the credential and see what the agent really sees.',
    objectives: [
      'Store the github secret as a reference to the `gh auth token` command',
      'Call https://api.github.com from `dev` so the proxy injects the secret',
      'Check what the agent sees in its environment variables (env)',
    ],
    hints: [
      '`sbx secret set SERVICE --command \'...\'` stores a reference, not the value.',
      "`sbx secret set github --command 'gh auth token'`, then `sbx exec dev curl https://api.github.com/user`.",
      'Finally `sbx exec dev env`. Note the value `proxy-managed`.',
    ],
    debrief: 'The agent only has the sentinel `proxy-managed`. The host proxy swaps the header only over HTTPS. Also try `curl http://api.github.com` and see the difference.',
  },
  m6: {
    title: 'Investigation: where does the traffic go?',
    story: 'Sandbox `ops` runs with a deny-all policy. The agent has to push changes over SSH to github.com (port 22) and download a package from PyPI. Allow only those ports and hosts, then check in the policy log which traffic went through the forward proxy and which went transparently.',
    objectives: [
      'Allow github.com on port 22 only',
      'Allow pypi.org',
      'Connect over SSH to git@github.com from `ops`',
      'Install a pip package in `ops` (forward proxy)',
      'Look at the policy log',
    ],
    hints: [
      'Add the port after a colon: `host:22`. Separate several hosts with commas.',
      '`sbx policy allow network github.com:22,pypi.org`, then `sbx exec ops ssh -T git@github.com` and `sbx exec ops pip install requests`.',
      '`sbx policy log` shows the PROXY column: forward or transparent.',
    ],
    debrief: 'SSH goes transparent: the policy applies, but no credentials are injected (SSH agent forwarding helps here). HTTP/HTTPS goes through the forward proxy, which can swap headers.',
  },
  m7: {
    title: 'A company kit and a big disk',
    story: 'Your team keeps a linter kit at `git+https://github.com/acme/kits.git#dir=lint`. You need a `lint` sandbox (agent claude, ~/my-project) with that kit and 40 GB of root FS space. Note: the default kit allowlist only lets docker.io through.',
    objectives: [
      'Add github.com/acme/ to kit.allowedSources (keep docker.io/)',
      'Create sandbox `lint` with the acme kit',
      'Root FS of sandbox `lint` = 40g',
    ],
    hints: [
      'Change settings with `sbx settings set KEY VALUE`. The value is a JSON list in single quotes.',
      "`sbx settings set kit.allowedSources '[\"docker.io/\",\"github.com/acme/\"]'`",
      'Put the environment variable before the command: `DOCKER_SANDBOXES_ROOT_SIZE=40g sbx create --name lint --kit git+https://github.com/acme/kits.git#dir=lint claude ~/my-project`.',
    ],
    debrief: 'Kits install tools as root, which is why their sources are allowlisted. Disk sizes and page size are set only when the sandbox is created.',
  },
  m8: {
    title: 'An incident in the payments repo',
    story: 'Sandbox `agent` works in direct mode on `~/payments`. During review you notice a new `.git/hooks/pre-commit` file that isn\'t in `git diff`. On top of that, the global policy has a broad `*.googleapis.com` wildcard the project doesn\'t need. Secure the environment.',
    objectives: [
      'Inspect the suspicious hook (cat ~/payments/.git/hooks/pre-commit)',
      'Remove sandbox `agent`',
      'Create sandbox `agent2` for ~/payments in clone mode',
      'Remove the *.googleapis.com rule from the policy',
    ],
    hints: [
      'Check the hook on the host with `cat`. In direct mode the agent can change files that run automatically.',
      '`sbx rm agent`, then `sbx run --clone --name agent2 claude ~/payments`.',
      '`sbx policy rm network --resource "*.googleapis.com"` (or `--id` from `sbx policy ls --wide`).',
    ],
    debrief: 'In clone mode the agent can\'t write to the original on the host, so it can\'t plant a hook. You review commits through the `sandbox-agent2` remote. Also delete the hook itself and trim the wildcards in the policy.',
  },
  m9: {
    title: 'Monday morning outage',
    story: 'You work on an Apple silicon Mac (arm64). `sbx` doesn\'t respond, and in sandbox `build` the build fails with a jemalloc error. The sandboxes hold a week of agent work, so you must NOT lose them. Fix the daemon and prepare a `build4k` sandbox where the build passes.',
    objectives: [
      'Diagnose the problem (`sbx diagnose` or the daemon logs)',
      'Bring the daemon back without data loss',
      'Sandbox `build4k` with --page-size 4k for ~/app',
      'The build passes in `build4k` (npm run build)',
      'Sandbox `research` still exists',
    ],
    hints: [
      '`sbx diagnose` points to both the daemon problem and the memory page size.',
      '`sbx daemon restart` doesn\'t delete data. Page size is set only at creation: `--page-size 4k`.',
      '`sbx create --name build4k --page-size 4k claude ~/app`, then `sbx exec build4k npm run build`.',
    ],
    debrief: 'The escalation order: diagnose, daemon logs, daemon restart, and only at the very end reset (with --preserve-secrets). Page size, disk and workspace mode are set only when the sandbox is created.',
  },
};
