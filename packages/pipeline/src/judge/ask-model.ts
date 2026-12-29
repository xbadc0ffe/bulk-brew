// One question, one `claude -p` call: own system prompt, no tools, no MCP
// servers, no settings, no memory, no saved session, started in an empty
// folder, so nothing of this project can reach the model but the question.
// Answers are saved one file per call, so a rerun asks only what is missing.

import { spawn } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT } from '../corpus.ts';

export const JUDGE_DIR = path.join(ROOT, 'data', 'review', 'judge');
export const ASKS_DIR = path.join(JUDGE_DIR, 'asks');

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];

export interface Question {
  /** File name of the answer within its run. */
  id: string;
  system: string;
  user: string;
  effort: Effort;
  /** What scoring needs to know: pair id, order, deck side. Never sent to the model. */
  about: Record<string, unknown>;
}

export interface CallUsage {
  /** Every token in, whether or not the provider had it cached. */
  tokensIn: number;
  cached: number;
  tokensOut: number;
  thinking: number;
  ms: number;
}

export interface Answer {
  id: string;
  hash: string;
  model: string;
  effort: Effort;
  about: Record<string, unknown>;
  text: string;
  /** The JSON object in the text; absent when there was none. */
  answer?: Record<string, unknown>;
  usage: CallUsage;
}

export type CallResult =
  | { kind: 'ok'; text: string; model: string; usage: CallUsage }
  /** The login's usage limit: every further call would fail too. */
  | { kind: 'limit'; message: string }
  | { kind: 'error'; message: string };

export type AskModel = (q: Question) => Promise<CallResult>;

export const MODEL = 'opus';

export function claudeArgs(q: Pick<Question, 'system' | 'effort'>): string[] {
  return [
    '-p',
    '--model',
    MODEL,
    '--effort',
    q.effort,
    '--safe-mode',
    '--system-prompt',
    q.system,
    '--tools',
    '',
    '--strict-mcp-config',
    '--setting-sources',
    '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--no-chrome',
    '--output-format',
    'json',
  ];
}

/** The parent session's own variables stay behind; the login's do not. */
export function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const own =
    /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(ENTRYPOINT|EXECPATH|MESSAGING_.*|SESSION_.*|CHILD_.*|STARTER_.*))$/;
  return Object.fromEntries(Object.entries(env).filter(([k]) => !own.test(k)));
}

const LIMIT = /usage limit|limit reached|hit your limit|rate.?limit|out of (extra )?usage/i;

/** Reads the one JSON object `--output-format json` prints. */
export function readResult(stdout: string, stderr: string): CallResult {
  let r: Record<string, unknown>;
  try {
    r = JSON.parse(stdout) as Record<string, unknown>;
  } catch {
    const message = `${stdout}\n${stderr}`.trim().slice(0, 300) || 'no output';
    return { kind: LIMIT.test(message) ? 'limit' : 'error', message };
  }
  const text = typeof r.result === 'string' ? r.result : '';
  if (r.is_error || r.subtype !== 'success') {
    const message = text.slice(0, 300) || String(r.subtype);
    const limited = r.api_error_status === 429 || LIMIT.test(message);
    return { kind: limited ? 'limit' : 'error', message };
  }
  const u = (r.usage ?? {}) as Record<string, number | undefined> & {
    output_tokens_details?: { thinking_tokens?: number };
  };
  const cached = u.cache_read_input_tokens ?? 0;
  return {
    kind: 'ok',
    text,
    model: Object.keys((r.modelUsage ?? {}) as object)[0] ?? 'unknown',
    usage: {
      tokensIn: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + cached,
      cached,
      tokensOut: u.output_tokens ?? 0,
      thinking: u.output_tokens_details?.thinking_tokens ?? 0,
      ms: Number(r.duration_ms ?? 0),
    },
  };
}

const TIMEOUT_MS = 10 * 60_000;

/** The real model call. */
export const askClaude: AskModel = (q) =>
  new Promise((resolve) => {
    const cwd = mkdtempSync(path.join(tmpdir(), 'question-'));
    const child = spawn('claude', claudeArgs(q), {
      cwd,
      env: childEnv(process.env),
      timeout: TIMEOUT_MS,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    const done = (r: CallResult) => {
      rmSync(cwd, { recursive: true, force: true });
      resolve(r);
    };
    child.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (err += d.toString('utf8')));
    child.on('error', (e) => done({ kind: 'error', message: e.message }));
    child.on('close', () => done(readResult(out, err)));
    child.stdin.on('error', () => undefined);
    child.stdin.end(q.user);
  });

/** The last whole JSON object in a text; models sometimes put words or a code fence around it. */
export function jsonIn(text: string): Record<string, unknown> | undefined {
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    for (let end = text.lastIndexOf('}'); end > start; end = text.lastIndexOf('}', end - 1)) {
      try {
        const v = JSON.parse(text.slice(start, end + 1)) as unknown;
        if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
      } catch {
        // Not this pair of braces.
      }
    }
  }
  return undefined;
}

export const questionHash = (q: Question): string =>
  createHash('sha256').update([MODEL, q.effort, q.system, q.user].join('\0')).digest('hex');

export interface RunOptions {
  dir: string;
  ask: AskModel;
  /** Most calls this run may make, failed ones included. */
  cap: number;
  atOnce: number;
  log?: (line: string) => void;
  /** Every call's tokens, one JSON line each, so the total over all runs is known. */
  ledger?: string;
}

export interface RunReport {
  asked: number;
  kept: number;
  failed: number;
  left: number;
  stopped?: 'cap' | 'limit' | 'errors';
  message?: string;
}

/** Calls in a row that may fail before the run gives up: the fault is then not the question. */
const MAX_FAILS_IN_A_ROW = 5;

/** Asks every question with no saved answer, a few at a time, until done, the cap, or a limit. */
export async function runQuestions(
  questions: readonly Question[],
  opts: RunOptions,
): Promise<RunReport> {
  mkdirSync(opts.dir, { recursive: true });
  const report: RunReport = { asked: 0, kept: 0, failed: 0, left: 0 };
  const todo: Question[] = [];
  for (const q of questions) {
    const file = path.join(opts.dir, `${q.id}.json`);
    if (!existsSync(file)) {
      todo.push(q);
      continue;
    }
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Answer;
    if (saved.hash !== questionHash(q))
      throw new Error(`${file} answers another question; give this run a new name`);
    report.kept++;
  }
  let failsInARow = 0;
  const queue = [...todo];
  const worker = async () => {
    while (queue.length && !report.stopped) {
      if (report.asked >= opts.cap) {
        report.stopped = 'cap';
        return;
      }
      const q = queue.shift()!;
      report.asked++;
      const r = await opts.ask(q);
      if (r.kind !== 'ok') {
        report.failed++;
        report.message = r.message;
        opts.log?.(`${q.id}: ${r.kind}: ${r.message}`);
        if (r.kind === 'limit') report.stopped = 'limit';
        else if (++failsInARow >= MAX_FAILS_IN_A_ROW) report.stopped ??= 'errors';
        continue;
      }
      failsInARow = 0;
      const parsed = jsonIn(r.text);
      const saved: Answer = {
        id: q.id,
        hash: questionHash(q),
        model: r.model,
        effort: q.effort,
        about: q.about,
        text: r.text,
        ...(parsed ? { answer: parsed } : {}),
        usage: r.usage,
      };
      // Written whole or not at all, so a crash leaves no half answer.
      const file = path.join(opts.dir, `${q.id}.json`);
      writeFileSync(`${file}.tmp`, JSON.stringify(saved, null, 2) + '\n');
      renameSync(`${file}.tmp`, file);
      if (opts.ledger)
        appendFileSync(
          opts.ledger,
          JSON.stringify({ run: path.basename(opts.dir), id: q.id, ...r.usage }) + '\n',
        );
      if (report.asked % 20 === 0) opts.log?.(`${report.asked} asked, ${queue.length} to go`);
    }
  };
  await Promise.all(Array.from({ length: opts.atOnce }, worker));
  report.left = questions.length - report.kept - (report.asked - report.failed);
  return report;
}

/** Every saved answer of a run, by id. */
export function readAnswers(dir: string): Answer[] {
  if (!existsSync(dir)) throw new Error(`no answers in ${dir}`);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as Answer);
}

export interface UsageSummary {
  calls: number;
  tokens: number;
  tokensPerCall: number;
  outPerCall: number;
  secondsPerCall: number;
}

export function usageOf(list: readonly CallUsage[]): UsageSummary {
  const sum = (f: (u: CallUsage) => number) => list.reduce((n, u) => n + f(u), 0);
  const per = (n: number) => (list.length ? Math.round(n / list.length) : 0);
  const tokens = sum((u) => u.tokensIn + u.tokensOut);
  return {
    calls: list.length,
    tokens,
    tokensPerCall: per(tokens),
    outPerCall: per(sum((u) => u.tokensOut)),
    secondsPerCall: list.length ? Math.round(sum((u) => u.ms) / list.length / 100) / 10 : 0,
  };
}
