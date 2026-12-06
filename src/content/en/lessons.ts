import { SRC, type Lesson } from '../types';

export const lessons: Lesson[] = [
  {
    chapter: 1,
    title: 'What is Docker Sandboxes?',
    icon: '🧭',
    goal: 'You understand why sandboxes for AI agents exist and how they differ from ordinary containers.',
    body: `AI coding agents (Claude Code, Codex, Copilot, Cursor…) work best **without constantly asking for permission**. But such an agent can also delete files, send data out to the world or install something dangerous. Docker Sandboxes flips the problem around: _"the sandbox is the safety, not the prompt"_. Safety comes from an isolated environment, not from approving every action.

A **sandbox** is a disposable, isolated environment where an agent works unattended. It has a real development environment and **scoped access** to files, network and secrets.

Key facts:
- A sandbox is a **microVM**, not a container. It has its **own kernel**, a **private Docker Engine**, its own file system and network.
- Everything is managed by one CLI: \`sbx\`. **Not** \`docker sandbox\`, and it does not require Docker Desktop.
- **Local**: the sandbox runs on your machine (hardware virtualization). **Cloud**: the same microVM model on Docker's infrastructure (\`--cloud\`).
- The CLI and local sandboxes are **free**, commercial use included. Cloud is billed by usage time, and AI model costs are separate.

Why not a plain container? A container shares the kernel with the host. An agent that needs Docker would get the host daemon socket (effectively root) or privileged Docker-in-Docker. A microVM gives full isolation, and the agent can still build images and run containers in its private daemon.`,
    keyTerms: [
      { term: 'sbx', def: 'The Docker Sandboxes CLI for managing local and cloud sandboxes.' },
      { term: 'microVM', def: 'A lightweight virtual machine with its own kernel. It is the trust boundary.' },
      { term: 'Local vs Cloud', def: 'Locally on your own hypervisor, or remotely on Docker infrastructure (--cloud).' },
    ],
    sources: [SRC.product, SRC.overview, SRC.architecture, SRC.faq],
  },
  {
    chapter: 2,
    title: 'Installation and your first sandbox',
    icon: '🚀',
    goal: 'You can install sbx, start an agent and take a sandbox through its whole lifecycle.',
    body: `**Requirements** (local sandboxes need hardware virtualization):
- macOS Sonoma 14+ on Apple silicon: \`brew trust docker/tap && brew install docker/tap/sbx\`
- Windows 11 x64 with **Windows Hypervisor Platform** enabled: \`winget install Docker.sbx\`
- Linux Ubuntu 24.04+ with **KVM**; your user must be in the \`kvm\` group (\`sudo usermod -aG kvm $USER\`)

Then sign in with \`sbx login\` (OAuth in the browser).

**First agent:**
\`\`\`
cd ~/my-project
sbx run claude            # creates the sandbox (if missing) and starts the agent
\`\`\`
Without a path, \`sbx run\` mounts the **current directory**. The default name is \`<agent>-<directory>\`, e.g. \`claude-my-project\`. Set your own with \`--name\`.

**Lifecycle:**
- \`sbx ls\` lists sandboxes (SANDBOX, AGENT, STATUS, PORTS, WORKSPACE, CREATED)
- \`sbx stop NAME\` stops the sandbox but **keeps** the VM and all its state: packages, images, agent history
- \`sbx run --name NAME\` **resumes** a stopped sandbox. There is no \`sbx start\` command!
- \`sbx exec NAME COMMAND\` runs a command in the sandbox (a stopped one is started first)
- \`sbx rm NAME\` deletes the VM **with everything in it** (irreversible, asks for confirmation; \`-f\` skips the prompt)
- \`sbx prune\` removes all **stopped** sandboxes (\`--dry-run\` shows a preview)

Built-in agents: \`claude, codex, copilot, cursor, devin, docker-agent, droid, kiro, opencode, shell\`. \`shell\` is a sandbox without an agent, for manual work.`,
    keyTerms: [
      { term: 'sbx run', def: 'Creates the sandbox if it does not exist and attaches to the agent session. Without PATH it mounts the current directory.' },
      { term: 'sbx stop', def: 'Stops the sandbox but keeps the VM and all its state.' },
      { term: 'sbx rm', def: 'Deletes the VM and everything in it (irreversible).' },
    ],
    sources: [SRC.install, SRC.getStarted, SRC.cliRun, SRC.cliStop, SRC.cliRm, SRC.cliPrune, SRC.agents],
  },
  {
    chapter: 3,
    title: 'Workspace modes: direct, clone, mountless',
    icon: '📁',
    goal: 'You pick the workspace mode that matches the risk and the task.',
    body: `The workspace is the host directory shared with the agent. Only this part of the host is visible from inside the microVM.

**1. Direct mount (default)**
- The host directory is mounted **read-write** via filesystem passthrough (virtiofs).
- It appears at **the same absolute path** as on the host.
- The agent's changes show up on the host **immediately**, deletions included.

**2. Clone mode (\`--clone\`)**
- The host repo is mounted **read-only** at \`/run/sandbox/source\`.
- The agent works on a **private Git clone** inside the sandbox.
- A remote \`sandbox-<name>\` is added to the host repo; through it you fetch and review the agent's commits. \`sbx rm\` removes that remote.
- The mode is set when the sandbox is created. It also helps when \`git status\` is slow on a big repo.

**3. Mountless (no workspace)**
- \`sbx create AGENT\` **without a path** mounts nothing from the host.
- The working directory is the template's \`WORKDIR\`, by default \`/home/agent/workspace\`.
- Move files with \`sbx cp\`.

Mind the difference: \`sbx run\` **without** a path mounts the current directory, while \`sbx create\` **without** a path creates a mountless sandbox.

Add extra directories as further paths, e.g. \`sbx run claude . ~/docs:ro\` (\`:ro\` means read-only). A workspace that overlaps sbx configuration or credential directories is **rejected**.`,
    keyTerms: [
      { term: 'Direct mount', def: 'Read-write mount. Changes land on the host right away.' },
      { term: '--clone', def: 'Read-only source at /run/sandbox/source plus a private clone. Remote sandbox-<name> on the host.' },
      { term: 'Mountless', def: 'Nothing mounted from the host. Workdir is /home/agent/workspace.' },
    ],
    sources: [SRC.architecture, SRC.security, SRC.cliRun, SRC.cliCreate, SRC.defaults],
  },
  {
    chapter: 4,
    title: 'Network policies',
    icon: '🌐',
    goal: 'You control where the agent may connect, following the principle of least privilege.',
    body: `Every outbound TCP connection from a sandbox goes through a **proxy on the host**, which enforces the policy. The default is **deny-by-default**: a connection is blocked unless it matches an allow rule.

**Presets** (\`sbx policy init\`, once; to choose again you need \`sbx policy reset\`):
- \`balanced\`: typical development traffic (AI services, package registries)
- \`deny-all\`: blocks everything, you add every host yourself
- \`allow-all\`: lets everything through (turns network protection off!)

On the first \`sbx run\` the CLI asks for a preset interactively.

**Rules:**
\`\`\`
sbx policy allow network registry.npmjs.org
sbx policy allow network "*.example.com,api.foo.com:443"
sbx policy deny network --sandbox web evil.com
sbx policy ls --wide          # rule IDs
sbx policy rm network --resource registry.npmjs.org
sbx policy log                # what was allowed/blocked
\`\`\`
- Patterns: \`*.example.com\` is one label, \`**.example.com\` is any depth, and \`**\` is everything. A bare \`*\` is **rejected**.
- A port suffix such as \`host:22\` limits the rule to that port.
- **Deny always beats allow.** Without \`--sandbox\` a rule is **global**.
- **ICMP is always blocked**; UDP is off by default (experimental feature).
- The host's \`localhost\` is **not** reachable from the sandbox, because it is a different machine. "Connection refused" is expected.
- The default rules contain broad wildcards (e.g. \`*.googleapis.com\`). Review them with \`sbx policy ls\` and trim them.`,
    keyTerms: [
      { term: 'Deny-by-default', def: 'Blocks everything without an allow rule.' },
      { term: 'Presets', def: 'allow-all, balanced, deny-all (sbx policy init).' },
      { term: 'Deny > allow', def: 'A deny rule takes precedence over allow.' },
    ],
    sources: [SRC.security, SRC.defaults, SRC.cliPolicy, SRC.cliPolicyInit, SRC.cliPolicyAllow, SRC.cliPolicyDeny, SRC.cliPolicyLog, SRC.troubleshooting],
  },
  {
    chapter: 5,
    title: 'Credentials and secrets',
    icon: '🔑',
    goal: 'You understand why real API keys never enter the microVM.',
    body: `An agent needs keys (Anthropic, OpenAI, GitHub…), but it should not **hold** them. Docker Sandboxes solves this like so:

1. You store the secret **on the host**: \`sbx secret set github\`. It goes to Keychain (macOS), Credential Manager (Windows) or Secret Service (Linux).
2. Inside the sandbox the agent only sees a **sentinel**, e.g. the value \`proxy-managed\`.
3. The agent's HTTPS request passes through the **proxy on the host**, which checks the policy and **swaps the header** for the real secret.
4. The real value **never enters the VM**.

So don't set a fake API key inside the sandbox; it can break requests. Injection works **only over HTTPS**; plain HTTP passes through without the swap.

\`\`\`
sbx secret set anthropic                     # interactive prompt (safest)
echo "$ANTHROPIC_API_KEY" | sbx secret set anthropic
sbx secret set github --command 'gh auth token'
sbx secret set openai --sandbox my-sandbox   # for one sandbox only
sbx secret ls
sbx secret rm github
\`\`\`
- \`--command\` and \`--ref\` (1Password, AWS Secrets Manager) store a **reference**, not the value. The command is resolved on the host and the result is cached for 55 minutes.
- \`-t/--token\` works, but the value stays in your shell history.
- A stored secret takes precedence over an environment variable for the same service.
- Claude subscription: type \`/login\` in the sandbox (OAuth); the session token stays on the host.
- **SSH agent forwarding** is on by default. Private keys stay on the host, so \`git push\` over SSH works. GPG and S/MIME keys are not available in the sandbox.
- \`sbx rm\` deletes secrets scoped to that sandbox, and \`sbx reset\` deletes all of them (unless you add \`--preserve-secrets\`).`,
    keyTerms: [
      { term: 'Sentinel', def: 'A placeholder value (e.g. proxy-managed) the agent sees instead of the key.' },
      { term: 'Proxy injection', def: 'The host proxy swaps the header, HTTPS only.' },
      { term: '--command', def: 'Stores a reference to a command. The value is resolved on the host (55m cache).' },
    ],
    sources: [SRC.credentials, SRC.cliSecretSet, SRC.architecture, SRC.getStarted, SRC.troubleshooting],
  },
  {
    chapter: 6,
    title: 'Architecture under the hood',
    icon: '🏗️',
    goal: 'You can draw what lives on the host, what lives in the microVM and how a request flows.',
    body: `**On the host:** the \`sbx\` CLI, the \`sandboxd\` daemon, the **forward proxy** (HTTP/HTTPS), transparent forwarding for other TCP, the secret store, the **MCP gateway**, the shared skills store, local stdio MCP servers.

**In the microVM:** its own kernel, the agent (with sudo), a **private Docker Engine**, the workspace (depending on the mode), a sentinel instead of keys.

**Network paths:**
- HTTP/HTTPS goes through the **forward proxy**, which enforces the policy and injects credentials.
- Other TCP (e.g. SSH on port 22) goes through **transparent** forwarding. The policy still applies, but **without** credential injection. The PROXY column of \`sbx policy log\` shows which path a connection took.
- Hostname rules work for non-HTTP TCP too, because the sandbox recovers the name from the DNS query.

**An authenticated request, step by step:**
1. The agent sends a request with the sentinel.
2. The request leaves the microVM.
3. The policy checks the destination.
4. The proxy fetches the credential from the host store.
5. The proxy swaps the header.
6. The response returns to the agent.

**MCP:** the agent connects to **one** endpoint, the MCP gateway on the host. Remote MCP servers run outside the sandbox. **Local stdio servers run on the host** with host privileges, so treat them as trusted code.

**Docker in the sandbox:** the agent has its own Docker daemon. It can build and run containers, but it cannot see the host daemon. Sandboxes don't share images or layers and cannot talk to each other directly.

**Persistence:** images, packages and agent state survive \`stop\`. They disappear only with \`sbx rm\`.`,
    keyTerms: [
      { term: 'Forward proxy', def: 'Host proxy for HTTP/HTTPS: policy and credential injection.' },
      { term: 'Transparent', def: 'Forwarding of other TCP (e.g. SSH): policy yes, injection no.' },
      { term: 'MCP gateway', def: 'A single endpoint on the host that brokers access to MCP servers.' },
    ],
    sources: [SRC.architecture, SRC.security, SRC.cliPolicyLog],
  },
  {
    chapter: 7,
    title: 'Customization: kits, templates, settings',
    icon: '🧩',
    goal: 'You tailor the sandbox environment in a repeatable and safe way.',
    body: `A **kit** is a YAML descriptor with files, published as a container image. It packages tools, credentials, network rules and configuration.
- A **workload kit** defines the base environment and the start command; you pass it as AGENT to \`sbx run/create\`.
- A **mixin kit** adds extras via \`--kit\` (the flag can be repeated).
\`\`\`
sbx run docker.io/sbx/claude:2.1.267 --kit docker.io/sbx/playwright:1.61.1
sbx run claude --kit ./internal-ca/
\`\`\`
- Kits install things **as root**, so their sources are limited by the \`kit.allowedSources\` allowlist (default \`docker.io/\`):
\`sbx settings set kit.allowedSources '["docker.io/","github.com/docker/"]'\`
- Docker recommends v3 kits, which require sbx v0.45+.

A **template** is the sandbox base image (\`-t/--template\`). Docker ships agent templates, and your own sets \`WORKDIR\` (default \`/home/agent/workspace\`).

**Disk size** is set with variables when the sandbox is **created** (they don't change existing sandboxes):
- \`DOCKER_SANDBOXES_ROOT_SIZE\`: root \`/\`, 20 GB by default, e.g. \`DOCKER_SANDBOXES_ROOT_SIZE=40g sbx run claude\`
- \`DOCKER_SANDBOXES_DOCKER_SIZE\`: \`/var/lib/docker\`, 10 GB by default
- \`DOCKER_SANDBOXES_CLONED_WORKSPACE_SIZE\`: the clone-mode volume

**Other:**
- \`-e KEY=VALUE\` / \`--env-file\` pass environment variables (since sbx 0.39).
- \`sbxenv.yaml\` is a declarative environment file for repeatable setup.
- \`--skills off|readonly|readwrite\` sets the shared skills store (readonly by default).
- Host settings: \`sbx settings get/set\`, e.g. \`telemetry.disabled\`, \`ssh.agentForwardingEnabled\`.
- Agent configuration from the host's \`~/.claude\` is **not** imported. Project configuration in the working directory is available.`,
    keyTerms: [
      { term: 'Kit', def: 'YAML with files as an OCI image. A workload defines the agent, a mixin adds to it (--kit).' },
      { term: 'kit.allowedSources', def: 'Allowlist of kit sources (default docker.io/).' },
      { term: 'DOCKER_SANDBOXES_ROOT_SIZE', def: 'Root FS size (20 GB by default). Applies only at creation.' },
    ],
    sources: [SRC.customize, SRC.cliRun, SRC.troubleshooting, SRC.configuration, SRC.faq, SRC.architecture],
  },
  {
    chapter: 8,
    title: 'Security: trust boundary and risks',
    icon: '🛡️',
    goal: 'You know what the sandbox protects, what it does NOT protect, and how to close the gaps.',
    body: `**Trust boundary = the microVM.** Inside it, the agent has full control (sudo, private Docker, the whole VM file system).

**Five isolation layers:**
1. **Hypervisor**: a separate kernel, no memory or processes shared with the host.
2. **Network**: TCP through the proxy, deny-by-default, ICMP blocked.
3. **Docker Engine**: a private daemon, no access to the host daemon.
4. **Workspace**: mountless, clone (read-only plus clone) or direct (read-write).
5. **Credentials**: only injected headers; raw values never enter the VM.

**Always blocked** (no policy can change this): the host FS outside mounts and the skills store, the host Docker daemon, direct sandbox↔sandbox traffic, outbound ICMP.

**Residual risks:**
- **Direct mode**: the agent can change files that run "by themselves": **Git hooks** in \`.git/hooks\` (they don't show up in \`git diff\`!), CI configuration, IDE tasks, Makefiles, \`package.json\` scripts, AI configuration. Review them before running, or use \`--clone\`.
- **Broad wildcards** in the default policy (e.g. \`*.googleapis.com\`): review \`sbx policy ls\` and trim.
- **Kits run as root**: guard \`kit.allowedSources\`.
- **Shared skills in readwrite mode**: one sandbox can change instructions used by another.
- **Local stdio MCP servers** run on the host with its privileges.
- **Secrets without a keychain** (e.g. headless Linux or some WSL setups) end up in a file protected only by permissions (0700).

Organizations can manage policies (network, FS, MCP) centrally with paid **governance**. When governance is active, local allow rules no longer count, while local deny rules still apply.`,
    keyTerms: [
      { term: 'Trust boundary', def: 'The microVM. Inside, the agent can do anything; outside, only what you allow.' },
      { term: 'Git hooks', def: 'A direct-mode risk: changes in .git/hooks are not visible in git diff.' },
      { term: 'Governance', def: 'Central organization policies. Local allows are ignored, denies still apply.' },
    ],
    sources: [SRC.security, SRC.defaults, SRC.credentials, SRC.faq],
  },
  {
    chapter: 9,
    title: 'Troubleshooting',
    icon: '🔧',
    goal: 'You diagnose common problems without destroying data.',
    body: `**Tools:**
- \`sbx diagnose\` checks the installation (\`--json\`, \`--format github-issue\`, \`--upload\`).
- \`sbx daemon logs [--tail N] [--follow]\` shows the daemon logs.
- \`sbx daemon restart\` restarts the daemon and does **not** delete sandbox data.
- \`sbx reset\` is the **last resort**: it stops all VMs and deletes ALL sandbox data and secrets. \`--preserve-secrets\` keeps the secrets.

**Common problems and fixes:**
- The daemon hangs: first \`daemon restart\`, and only then, if needed, \`reset\`.
- A sandbox doesn't respond: \`sbx stop NAME\`, then \`sbx run --name NAME\`.
- Network blocked: \`sbx policy ls\` and \`sbx policy log\`, then \`sbx policy allow network HOST\`.
- Host localhost unreachable: that's how isolation works, not a bug.
- **arm64 (Apple silicon / Linux arm)**: large memory pages break some tools (e.g. jemalloc). Recreate the sandbox with \`--page-size 4k\`. The flag only works at creation; check it with \`sbx exec NAME getconf PAGESIZE\`.
- Out of disk space: recreate the sandbox with a larger \`DOCKER_SANDBOXES_ROOT_SIZE\` / \`DOCKER_SANDBOXES_DOCKER_SIZE\`.
- Slow \`git status\` on a big repo: use \`--clone\`.
- Kit blocked: add its source to \`kit.allowedSources\`.
- Certificate errors behind an inspecting proxy: install the root CA (\`update-ca-certificates\`) and don't override \`SSL_CERT_FILE\` with just the company CA.
- Commit signing: use an SSH key from the forwarded agent (\`key::$(ssh-add -L | head -n 1)\`), since GPG is unavailable.
- An sbx downgrade broke the daemon (incompatible database version): \`sbx reset --preserve-secrets\`.
- Linux: state on eCryptfs can break image pulls; \`sbx diagnose\` detects it.
- Windows: \`\\\\wsl.localhost\\...\` paths in clone mode need \`git config --global --add safe.directory ...\`.`,
    keyTerms: [
      { term: 'sbx diagnose', def: 'Checks the state of the installation.' },
      { term: 'daemon restart vs reset', def: 'Restart keeps the data. Reset deletes everything.' },
      { term: '--page-size 4k', def: 'Fixes page-size-sensitive tools on arm64 (creation only).' },
    ],
    sources: [SRC.troubleshooting, SRC.cliRun, SRC.credentials],
  },
];
