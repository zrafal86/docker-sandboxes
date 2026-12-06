import type { SimState } from '../engine/types';

export const SRC = {
  product: 'https://www.docker.com/products/docker-sandboxes/',
  overview: 'https://docs.docker.com/ai/sandboxes/',
  getStarted: 'https://docs.docker.com/ai/sandboxes/get-started/',
  install: 'https://docs.docker.com/ai/sandboxes/install/',
  architecture: 'https://docs.docker.com/ai/sandboxes/architecture/',
  security: 'https://docs.docker.com/ai/sandboxes/security/',
  defaults: 'https://docs.docker.com/ai/sandboxes/security/defaults/',
  credentials: 'https://docs.docker.com/ai/sandboxes/configuration/credentials/',
  configuration: 'https://docs.docker.com/ai/sandboxes/configuration/',
  customize: 'https://docs.docker.com/ai/sandboxes/customize/',
  agents: 'https://docs.docker.com/ai/sandboxes/agents/',
  troubleshooting: 'https://docs.docker.com/ai/sandboxes/troubleshooting/',
  faq: 'https://docs.docker.com/ai/sandboxes/faq/',
  cli: 'https://docs.docker.com/reference/cli/sbx/',
  cliRun: 'https://docs.docker.com/reference/cli/sbx/run/',
  cliCreate: 'https://docs.docker.com/reference/cli/sbx/create/',
  cliStop: 'https://docs.docker.com/reference/cli/sbx/stop/',
  cliRm: 'https://docs.docker.com/reference/cli/sbx/rm/',
  cliExec: 'https://docs.docker.com/reference/cli/sbx/exec/',
  cliPrune: 'https://docs.docker.com/reference/cli/sbx/prune/',
  cliPolicy: 'https://docs.docker.com/reference/cli/sbx/policy/',
  cliPolicyInit: 'https://docs.docker.com/reference/cli/sbx/policy/init/',
  cliPolicyAllow: 'https://docs.docker.com/reference/cli/sbx/policy/allow/network/',
  cliPolicyDeny: 'https://docs.docker.com/reference/cli/sbx/policy/deny/network/',
  cliPolicyRm: 'https://docs.docker.com/reference/cli/sbx/policy/rm/network/',
  cliPolicyLog: 'https://docs.docker.com/reference/cli/sbx/policy/log/',
  cliSecretSet: 'https://docs.docker.com/reference/cli/sbx/secret/set/',
} as const;

export interface Lesson {
  chapter: number;
  title: string;
  icon: string;
  goal: string;
  /** Mini-markdown: akapity, listy "- ", `kod`, **pogrubienie**, bloki ``` */
  body: string;
  keyTerms: { term: string; def: string }[];
  sources: string[];
}

export interface Objective {
  text: string;
  check: (s: SimState) => boolean;
}

export interface Mission {
  id: string;
  chapter: number;
  title: string;
  story: string;
  setup: () => SimState;
  objectives: Objective[];
  /** misja przegrana, jeśli zwraca komunikat (np. użyto sbx reset) */
  failIf?: (s: SimState) => string | null;
  hints: [string, string, string];
  /** referencyjne rozwiązanie — test sprawdza, że spełnia cele; prefiks '!' = komenda ma zakończyć się błędem */
  solution: string[];
  debrief: string;
}

/** Translatable mission texts; objectives in the same order as Mission.objectives. */
export interface MissionText {
  title: string;
  story: string;
  objectives: string[];
  hints: [string, string, string];
  debrief: string;
}

export type Question =
  | { id: string; chapter: number; type: 'single'; q: string; options: string[]; answer: number; explain: string; source: string }
  | { id: string; chapter: number; type: 'multi'; q: string; options: string[]; answer: number[]; explain: string; source: string }
  | { id: string; chapter: number; type: 'tf'; q: string; answer: boolean; explain: string; source: string }
  | { id: string; chapter: number; type: 'fill'; q: string; answer: string[]; placeholder?: string; explain: string; source: string };

export interface DefenderCard {
  id: string;
  title: string;
  incident: string;
  /** pytanie 1: jakie to ryzyko */
  risks: string[];
  risk: number;
  /** pytanie 2: najlepsza obrona */
  defenses: string[];
  defense: number;
  explain: string;
  source: string;
}

export type Puzzle =
  | { id: string; chapter: number; kind: 'order'; title: string; intro: string; items: string[]; explain: string; source: string }
  | {
      id: string;
      chapter: number;
      kind: 'zones';
      title: string;
      intro: string;
      zones: string[];
      items: { label: string; zone: number }[];
      explain: string;
      source: string;
    };
