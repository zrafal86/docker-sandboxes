import { SRC, type Lesson } from './types';

export const lessons: Lesson[] = [
  {
    chapter: 1,
    title: 'Czym jest Docker Sandboxes?',
    icon: '🧭',
    goal: 'Rozumiesz, po co istnieją sandboxy dla agentów AI i czym różnią się od zwykłych kontenerów.',
    body: `Agenci AI do kodowania (Claude Code, Codex, Copilot, Cursor…) najlepiej działają **bez ciągłego pytania o zgodę**. Taki agent może jednak usunąć pliki, wysłać dane w świat albo zainstalować coś groźnego. Docker Sandboxes odwraca ten problem: _„the sandbox is the safety, not the prompt”_. Bezpieczeństwo daje izolowane środowisko, a nie potwierdzanie każdej akcji.

**Sandbox** to jednorazowe, izolowane środowisko, w którym agent pracuje bez nadzoru. Ma prawdziwe środowisko deweloperskie i **ograniczony (scoped) dostęp** do plików, sieci i sekretów.

Najważniejsze fakty:
- Sandbox to **microVM**, a nie kontener. Ma **własne jądro**, **prywatny Docker Engine**, własny system plików i sieć.
- Wszystkim zarządza jedno CLI: \`sbx\`. **Nie** \`docker sandbox\` i nie wymaga Docker Desktop.
- **Local**: sandbox działa na Twoim komputerze (wirtualizacja sprzętowa). **Cloud**: ten sam model microVM na infrastrukturze Dockera (\`--cloud\`).
- CLI i lokalne sandboxy są **darmowe**, także komercyjnie. Cloud jest płatny za czas użycia, a koszty modeli AI są osobne.

Dlaczego nie zwykły kontener? Kontener współdzieli jądro z hostem. Agent, który potrzebuje Dockera, dostawałby socket demona hosta (czyli de facto roota) albo uprzywilejowany Docker-in-Docker. MicroVM daje pełną izolację, a mimo to agent może budować obrazy i uruchamiać kontenery w swoim prywatnym demonie.`,
    keyTerms: [
      { term: 'sbx', def: 'CLI Docker Sandboxes do zarządzania sandboxami lokalnymi i chmurowymi.' },
      { term: 'microVM', def: 'Lekka maszyna wirtualna z własnym jądrem. Jest granicą zaufania (trust boundary).' },
      { term: 'Local vs Cloud', def: 'Lokalnie na własnym hypervisorze albo zdalnie na infrastrukturze Dockera (--cloud).' },
    ],
    sources: [SRC.product, SRC.overview, SRC.architecture, SRC.faq],
  },
  {
    chapter: 2,
    title: 'Instalacja i pierwszy sandbox',
    icon: '🚀',
    goal: 'Potrafisz zainstalować sbx, uruchomić agenta i przeprowadzić sandbox przez cały cykl życia.',
    body: `**Wymagania** (dla sandboxów lokalnych potrzebna jest wirtualizacja sprzętowa):
- macOS Sonoma 14+ na Apple silicon: \`brew trust docker/tap && brew install docker/tap/sbx\`
- Windows 11 x64 z włączoną **Windows Hypervisor Platform**: \`winget install Docker.sbx\`
- Linux Ubuntu 24.04+ z **KVM**; użytkownik musi być w grupie \`kvm\` (\`sudo usermod -aG kvm $USER\`)

Potem zaloguj się przez \`sbx login\` (OAuth w przeglądarce).

**Pierwszy agent:**
\`\`\`
cd ~/my-project
sbx run claude            # tworzy sandbox (jeśli nie istnieje) i startuje agenta
\`\`\`
Bez ścieżki \`sbx run\` montuje **bieżący katalog**. Domyślna nazwa to \`<agent>-<katalog>\`, np. \`claude-my-project\`. Własną nadasz flagą \`--name\`.

**Cykl życia:**
- \`sbx ls\` pokazuje sandboxy (SANDBOX, AGENT, STATUS, PORTS, WORKSPACE, CREATED)
- \`sbx stop NAZWA\` zatrzymuje sandbox, ale **zachowuje** VM i cały stan: pakiety, obrazy, historię agenta
- \`sbx run --name NAZWA\` **wznawia** zatrzymany sandbox. Komendy \`sbx start\` nie ma!
- \`sbx exec NAZWA KOMENDA\` uruchamia komendę w sandboxie (zatrzymany najpierw wystartuje)
- \`sbx rm NAZWA\` usuwa VM **z całą zawartością** (nieodwracalne, pyta o potwierdzenie; \`-f\` pomija pytanie)
- \`sbx prune\` usuwa wszystkie **zatrzymane** sandboxy (\`--dry-run\` pokaże podgląd)

Wbudowani agenci: \`claude, codex, copilot, cursor, devin, docker-agent, droid, kiro, opencode, shell\`. \`shell\` to sandbox bez agenta, do ręcznej pracy.`,
    keyTerms: [
      { term: 'sbx run', def: 'Tworzy sandbox, jeśli go nie ma, i dołącza do sesji agenta. Bez PATH montuje bieżący katalog.' },
      { term: 'sbx stop', def: 'Zatrzymuje sandbox, ale zachowuje VM i cały stan.' },
      { term: 'sbx rm', def: 'Usuwa VM i wszystko w niej (nieodwracalne).' },
    ],
    sources: [SRC.install, SRC.getStarted, SRC.cliRun, SRC.cliStop, SRC.cliRm, SRC.cliPrune, SRC.agents],
  },
  {
    chapter: 3,
    title: 'Tryby workspace: direct, clone, mountless',
    icon: '📁',
    goal: 'Wybierasz tryb workspace odpowiedni do ryzyka i zadania.',
    body: `Workspace to katalog hosta udostępniony agentowi. Tylko ten fragment hosta jest widoczny z wnętrza microVM.

**1. Direct mount (domyślny)**
- Katalog hosta jest montowany **read-write** przez filesystem passthrough (virtiofs).
- Pojawia się pod **tą samą ścieżką absolutną** co na hoście.
- Zmiany agenta widać na hoście **natychmiast**, łącznie z usuwaniem plików.

**2. Clone mode (\`--clone\`)**
- Repo z hosta jest montowane **tylko do odczytu** w \`/run/sandbox/source\`.
- Agent pracuje na **prywatnym klonie** Git wewnątrz sandboxa.
- Do repo hosta dochodzi remote \`sandbox-<nazwa>\`, przez który pobierasz commity agenta i je recenzujesz. \`sbx rm\` usuwa ten remote.
- Tryb ustawia się przy tworzeniu sandboxa. Przydaje się też, gdy \`git status\` na dużym repo działa wolno.

**3. Mountless (bez workspace)**
- \`sbx create AGENT\` **bez ścieżki** nie montuje niczego z hosta.
- Katalog roboczy to \`WORKDIR\` szablonu, domyślnie \`/home/agent/workspace\`.
- Pliki przenosisz przez \`sbx cp\`.

Uwaga na różnicę: \`sbx run\` **bez** ścieżki montuje bieżący katalog, a \`sbx create\` **bez** ścieżki tworzy sandbox mountless.

Dodatkowe katalogi podajesz jako kolejne ścieżki, np. \`sbx run claude . ~/docs:ro\` (\`:ro\` oznacza tylko do odczytu). Workspace nachodzący na katalogi konfiguracji lub poświadczeń sbx jest **odrzucany**.`,
    keyTerms: [
      { term: 'Direct mount', def: 'Montowanie read-write. Zmiany od razu na hoście.' },
      { term: '--clone', def: 'Źródło read-only w /run/sandbox/source plus prywatny klon. Remote sandbox-<name> na hoście.' },
      { term: 'Mountless', def: 'Brak montowania z hosta. Workdir to /home/agent/workspace.' },
    ],
    sources: [SRC.architecture, SRC.security, SRC.cliRun, SRC.cliCreate, SRC.defaults],
  },
  {
    chapter: 4,
    title: 'Polityki sieciowe',
    icon: '🌐',
    goal: 'Kontrolujesz, dokąd agent może się łączyć, zgodnie z zasadą najmniejszych uprawnień.',
    body: `Każde wychodzące połączenie TCP z sandboxa przechodzi przez **proxy na hoście**, które egzekwuje politykę. Domyślnie obowiązuje **deny-by-default**: połączenie jest blokowane, jeśli nie pasuje do żadnej reguły allow.

**Presety** (\`sbx policy init\`, jednorazowo; ponowny wybór dopiero po \`sbx policy reset\`):
- \`balanced\`: typowy ruch deweloperski (usługi AI, rejestry pakietów)
- \`deny-all\`: blokuje wszystko, każdy host dodajesz sam
- \`allow-all\`: przepuszcza wszystko (wyłącza ochronę sieciową!)

Przy pierwszym \`sbx run\` CLI pyta o preset interaktywnie.

**Reguły:**
\`\`\`
sbx policy allow network registry.npmjs.org
sbx policy allow network "*.example.com,api.foo.com:443"
sbx policy deny network --sandbox web evil.com
sbx policy ls --wide          # ID reguł
sbx policy rm network --resource registry.npmjs.org
sbx policy log                # co było dozwolone/zablokowane
\`\`\`
- Wzorce: \`*.example.com\` to jedna etykieta, \`**.example.com\` to dowolna głębokość, a \`**\` to wszystko. Sama \`*\` jest **odrzucana**.
- Sufiks portu, np. \`host:22\`, ogranicza regułę do tego portu.
- **Deny zawsze wygrywa z allow.** Bez \`--sandbox\` reguła jest **globalna**.
- **ICMP jest zawsze blokowany**, UDP jest domyślnie wyłączony (funkcja eksperymentalna).
- \`localhost\` hosta **nie** jest osiągalny z sandboxa, bo to inna maszyna. „Connection refused” to oczekiwane zachowanie.
- Domyślne reguły zawierają szerokie wildcardy (np. \`*.googleapis.com\`). Przejrzyj je przez \`sbx policy ls\` i przytnij.`,
    keyTerms: [
      { term: 'Deny-by-default', def: 'Blokuje wszystko, co nie ma reguły allow.' },
      { term: 'Presety', def: 'allow-all, balanced, deny-all (sbx policy init).' },
      { term: 'Deny > allow', def: 'Reguła deny ma pierwszeństwo przed allow.' },
    ],
    sources: [SRC.security, SRC.defaults, SRC.cliPolicy, SRC.cliPolicyInit, SRC.cliPolicyAllow, SRC.cliPolicyDeny, SRC.cliPolicyLog, SRC.troubleshooting],
  },
  {
    chapter: 5,
    title: 'Poświadczenia i sekrety',
    icon: '🔑',
    goal: 'Rozumiesz, dlaczego prawdziwe klucze API nigdy nie trafiają do microVM.',
    body: `Agent potrzebuje kluczy (Anthropic, OpenAI, GitHub…), ale nie powinien ich **posiadać**. Docker Sandboxes rozwiązuje to tak:

1. Sekret zapisujesz **na hoście**: \`sbx secret set github\`. Trafia do Keychain (macOS), Credential Manager (Windows) albo Secret Service (Linux).
2. W sandboxie agent widzi tylko **sentinel**, np. wartość \`proxy-managed\`.
3. Żądanie HTTPS agenta przechodzi przez **proxy na hoście**, które sprawdza politykę i **podmienia nagłówek** na prawdziwy sekret.
4. Prawdziwa wartość **nigdy nie wchodzi do VM**.

Dlatego nie ustawiaj w sandboxie fałszywego klucza API, bo może to zepsuć żądania. Wstrzykiwanie działa **tylko przy HTTPS**, a zwykły HTTP przechodzi bez podmiany.

\`\`\`
sbx secret set anthropic                     # interaktywny prompt (najbezpieczniej)
echo "$ANTHROPIC_API_KEY" | sbx secret set anthropic
sbx secret set github --command 'gh auth token'
sbx secret set openai --sandbox my-sandbox   # tylko dla jednego sandboxa
sbx secret ls
sbx secret rm github
\`\`\`
- \`--command\` i \`--ref\` (1Password, AWS Secrets Manager) zapisują **odwołanie**, a nie wartość. Komenda jest rozwiązywana na hoście, a wynik trzymany w cache przez 55 minut.
- \`-t/--token\` działa, ale wartość zostaje w historii powłoki.
- Zapisany sekret ma pierwszeństwo przed zmienną środowiskową dla tej samej usługi.
- Subskrypcja Claude: w sandboxie wpisz \`/login\` (OAuth), a token sesji zostaje na hoście.
- **SSH agent forwarding** jest domyślnie włączony. Klucze prywatne zostają na hoście, więc \`git push\` przez SSH działa. Kluczy GPG i S/MIME w sandboxie nie ma.
- \`sbx rm\` usuwa sekrety o zasięgu danego sandboxa, a \`sbx reset\` usuwa wszystkie (chyba że dodasz \`--preserve-secrets\`).`,
    keyTerms: [
      { term: 'Sentinel', def: 'Zastępcza wartość (np. proxy-managed) widoczna dla agenta zamiast klucza.' },
      { term: 'Wstrzykiwanie przez proxy', def: 'Proxy na hoście podmienia nagłówek tylko dla HTTPS.' },
      { term: '--command', def: 'Zapisuje odwołanie do komendy. Wartość jest rozwiązywana na hoście (cache 55m).' },
    ],
    sources: [SRC.credentials, SRC.cliSecretSet, SRC.architecture, SRC.getStarted, SRC.troubleshooting],
  },
  {
    chapter: 6,
    title: 'Architektura pod maską',
    icon: '🏗️',
    goal: 'Potrafisz narysować, co jest na hoście, co w microVM i jak płynie żądanie.',
    body: `**Na hoście:** CLI \`sbx\`, demon \`sandboxd\`, **forward proxy** (HTTP/HTTPS), przekazywanie transparent dla pozostałego TCP, magazyn sekretów, **MCP gateway**, magazyn shared skills, lokalne serwery MCP stdio.

**W microVM:** własne jądro, agent (z sudo), **prywatny Docker Engine**, workspace (zależnie od trybu), sentinel zamiast kluczy.

**Ścieżki ruchu sieciowego:**
- HTTP/HTTPS przechodzi przez **forward proxy**, które egzekwuje politykę i wstrzykuje poświadczenia.
- Inne TCP (np. SSH na port 22) idzie przez **transparent** forwarding. Polityka nadal działa, ale **bez** wstrzykiwania poświadczeń. Kolumna PROXY w \`sbx policy log\` pokazuje, którą ścieżką poszło połączenie.
- Reguły hostname działają też dla TCP spoza HTTP, bo sandbox odtwarza nazwę z zapytania DNS.

**Uwierzytelnione żądanie, krok po kroku:**
1. Agent wysyła żądanie z sentinelem.
2. Żądanie opuszcza microVM.
3. Polityka sprawdza cel.
4. Proxy pobiera poświadczenie z magazynu na hoście.
5. Proxy podmienia nagłówek.
6. Odpowiedź wraca do agenta.

**MCP:** agent łączy się z **jednym** endpointem, czyli MCP gateway na hoście. Zdalne serwery MCP działają poza sandboxem. **Lokalne serwery stdio działają na hoście** z uprawnieniami hosta, więc traktuj je jako zaufany kod.

**Docker w sandboxie:** agent ma własny demon Docker. Może budować i uruchamiać kontenery, ale nie widzi demona hosta. Sandboxy nie współdzielą obrazów ani warstw i nie mogą komunikować się ze sobą bezpośrednio.

**Trwałość:** obrazy, pakiety i stan agenta przetrwają \`stop\`. Znikają dopiero przy \`sbx rm\`.`,
    keyTerms: [
      { term: 'Forward proxy', def: 'Proxy hosta dla HTTP/HTTPS: polityka i wstrzykiwanie poświadczeń.' },
      { term: 'Transparent', def: 'Przekazywanie innego TCP (np. SSH): polityka tak, wstrzykiwanie nie.' },
      { term: 'MCP gateway', def: 'Pojedynczy endpoint na hoście pośredniczący w dostępie do serwerów MCP.' },
    ],
    sources: [SRC.architecture, SRC.security, SRC.cliPolicyLog],
  },
  {
    chapter: 7,
    title: 'Customizacja: kits, templates, ustawienia',
    icon: '🧩',
    goal: 'Dostosowujesz środowisko sandboxa powtarzalnie i bezpiecznie.',
    body: `**Kit** to deskryptor YAML z plikami, publikowany jako obraz kontenera. Pakuje narzędzia, poświadczenia, reguły sieciowe i konfigurację.
- **workload kit** definiuje bazowe środowisko i komendę startową; podajesz go jako AGENT do \`sbx run/create\`.
- **mixin kit** dodaje dodatki przez \`--kit\` (flagę można powtarzać).
\`\`\`
sbx run docker.io/sbx/claude:2.1.267 --kit docker.io/sbx/playwright:1.61.1
sbx run claude --kit ./internal-ca/
\`\`\`
- Kity instalują rzeczy **jako root**, więc źródła ogranicza allowlista \`kit.allowedSources\` (domyślnie \`docker.io/\`):
\`sbx settings set kit.allowedSources '["docker.io/","github.com/docker/"]'\`
- Docker zaleca kity v3, które wymagają sbx v0.45+.

**Template** to obraz bazowy sandboxa (\`-t/--template\`). Docker dostarcza szablony agentów, a własny ustawia \`WORKDIR\` (domyślnie \`/home/agent/workspace\`).

**Rozmiar dysku** ustawiasz zmiennymi przy **tworzeniu** sandboxa (istniejących sandboxów nie zmieniają):
- \`DOCKER_SANDBOXES_ROOT_SIZE\`: root \`/\`, domyślnie 20 GB, np. \`DOCKER_SANDBOXES_ROOT_SIZE=40g sbx run claude\`
- \`DOCKER_SANDBOXES_DOCKER_SIZE\`: \`/var/lib/docker\`, domyślnie 10 GB
- \`DOCKER_SANDBOXES_CLONED_WORKSPACE_SIZE\`: wolumen trybu clone

**Inne:**
- \`-e KEY=VALUE\` / \`--env-file\` przekazują zmienne środowiskowe (od sbx 0.39).
- \`sbxenv.yaml\` to deklaratywny plik środowiska dla powtarzalnej konfiguracji.
- \`--skills off|readonly|readwrite\` ustawia magazyn shared skills (domyślnie readonly).
- Ustawienia hosta: \`sbx settings get/set\`, np. \`telemetry.disabled\`, \`ssh.agentForwardingEnabled\`.
- Konfiguracja agenta z \`~/.claude\` hosta **nie** jest importowana. Konfiguracja projektu w katalogu roboczym jest dostępna.`,
    keyTerms: [
      { term: 'Kit', def: 'YAML z plikami jako obraz OCI. Workload definiuje agenta, mixin dodaje (--kit).' },
      { term: 'kit.allowedSources', def: 'Allowlista źródeł kitów (domyślnie docker.io/).' },
      { term: 'DOCKER_SANDBOXES_ROOT_SIZE', def: 'Rozmiar root FS (domyślnie 20 GB). Działa tylko przy tworzeniu.' },
    ],
    sources: [SRC.customize, SRC.cliRun, SRC.troubleshooting, SRC.configuration, SRC.faq, SRC.architecture],
  },
  {
    chapter: 8,
    title: 'Bezpieczeństwo: granica zaufania i ryzyka',
    icon: '🛡️',
    goal: 'Wiesz, co sandbox chroni, a czego NIE chroni, i jak domknąć luki.',
    body: `**Granica zaufania = microVM.** Wewnątrz agent ma pełną kontrolę (sudo, prywatny Docker, cały FS maszyny wirtualnej).

**Pięć warstw izolacji:**
1. **Hypervisor**: osobne jądro, brak współdzielonej pamięci i procesów z hostem.
2. **Sieć**: TCP przez proxy, deny-by-default, ICMP zablokowany.
3. **Docker Engine**: prywatny demon, brak dostępu do demona hosta.
4. **Workspace**: mountless, clone (read-only plus klon) albo direct (read-write).
5. **Poświadczenia**: tylko wstrzykiwane nagłówki, surowe wartości nie wchodzą do VM.

**Zawsze zablokowane** (polityką nie da się tego zmienić): FS hosta poza montowaniami i magazynem skills, demon Docker hosta, bezpośredni ruch sandbox↔sandbox, ICMP na zewnątrz.

**Ryzyka rezydualne:**
- **Direct mode**: agent może zmienić pliki, które wykonują się „same”: **hooki Git** w \`.git/hooks\` (nie widać ich w \`git diff\`!), konfigurację CI, zadania IDE, Makefile, skrypty w \`package.json\`, konfigurację AI. Przejrzyj je przed uruchomieniem albo użyj \`--clone\`.
- **Szerokie wildcardy** w domyślnej polityce (np. \`*.googleapis.com\`): przejrzyj \`sbx policy ls\` i przytnij.
- **Kity działają jako root**: pilnuj \`kit.allowedSources\`.
- **Shared skills w trybie readwrite**: jeden sandbox może zmienić instrukcje używane przez inny.
- **Lokalne serwery MCP stdio** działają na hoście z jego uprawnieniami.
- **Sekrety bez keychaina** (np. headless Linux lub część konfiguracji WSL) lądują w pliku chronionym tylko uprawnieniami (0700).

Organizacje mogą centralnie zarządzać politykami (sieć, FS, MCP) w ramach płatnego **governance**. Gdy działa governance, lokalne reguły allow przestają się liczyć, a lokalne deny nadal obowiązują.`,
    keyTerms: [
      { term: 'Trust boundary', def: 'microVM. Wewnątrz agent może wszystko, na zewnątrz tylko to, na co pozwolisz.' },
      { term: 'Hooki Git', def: 'Ryzyko trybu direct: zmiany w .git/hooks nie są widoczne w git diff.' },
      { term: 'Governance', def: 'Centralne polityki organizacji. Lokalne allow są ignorowane, deny nadal działają.' },
    ],
    sources: [SRC.security, SRC.defaults, SRC.credentials, SRC.faq],
  },
  {
    chapter: 9,
    title: 'Troubleshooting',
    icon: '🔧',
    goal: 'Diagnozujesz typowe problemy bez niszczenia danych.',
    body: `**Narzędzia:**
- \`sbx diagnose\` sprawdza instalację (\`--json\`, \`--format github-issue\`, \`--upload\`).
- \`sbx daemon logs [--tail N] [--follow]\` pokazuje logi demona.
- \`sbx daemon restart\` restartuje demon i **nie** usuwa danych sandboxów.
- \`sbx reset\` **ostateczność**: zatrzymuje wszystkie VM i usuwa WSZYSTKIE dane sandboxów oraz sekrety. \`--preserve-secrets\` zachowuje sekrety.

**Typowe problemy i rozwiązania:**
- Demon się zawiesił: najpierw \`daemon restart\`, a dopiero potem ewentualnie \`reset\`.
- Sandbox nie odpowiada: \`sbx stop NAZWA\`, potem \`sbx run --name NAZWA\`.
- Sieć zablokowana: \`sbx policy ls\` i \`sbx policy log\`, potem \`sbx policy allow network HOST\`.
- localhost hosta nieosiągalny: tak działa izolacja, to nie błąd.
- **arm64 (Apple silicon / Linux arm)**: duże strony pamięci psują część narzędzi (np. jemalloc). Utwórz sandbox ponownie z \`--page-size 4k\`. Flaga działa tylko przy tworzeniu, a sprawdzisz ją przez \`sbx exec NAZWA getconf PAGESIZE\`.
- Brak miejsca na dysku: utwórz sandbox ponownie z większym \`DOCKER_SANDBOXES_ROOT_SIZE\` / \`DOCKER_SANDBOXES_DOCKER_SIZE\`.
- Wolny \`git status\` na dużym repo: użyj \`--clone\`.
- Kit zablokowany: dodaj źródło do \`kit.allowedSources\`.
- Błędy certyfikatów za proxy inspekcyjnym: zainstaluj root CA (\`update-ca-certificates\`) i nie nadpisuj \`SSL_CERT_FILE\` samym CA firmy.
- Podpisywanie commitów: użyj klucza SSH z forwardowanego agenta (\`key::$(ssh-add -L | head -n 1)\`), bo GPG jest niedostępny.
- Downgrade sbx zepsuł demona (niezgodna wersja bazy): \`sbx reset --preserve-secrets\`.
- Linux: stan na eCryptfs może psuć pobieranie obrazów; \`sbx diagnose\` to wykrywa.
- Windows: ścieżki \`\\\\wsl.localhost\\...\` w trybie clone wymagają \`git config --global --add safe.directory ...\`.`,
    keyTerms: [
      { term: 'sbx diagnose', def: 'Sprawdza stan instalacji.' },
      { term: 'daemon restart vs reset', def: 'Restart zachowuje dane. Reset usuwa wszystko.' },
      { term: '--page-size 4k', def: 'Naprawia narzędzia wrażliwe na rozmiar strony na arm64 (tylko przy tworzeniu).' },
    ],
    sources: [SRC.troubleshooting, SRC.cliRun, SRC.credentials],
  },
];
