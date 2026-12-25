/**
 * Measures the news agent on data/eval/news/cases.json with the real model.
 * Skipped unless GEMINI_LIVE is set; needs GEMINI_API_KEY and GEMINI_MODEL, e.g. from apps/api/.env:
 *   GEMINI_LIVE=1 node --env-file=apps/api/.env node_modules/vitest/vitest.mjs run apps/api/test/news-eval.live.test.ts --reporter=default
 * At most three calls per case, and one more try after an invalid answer. EVAL_RPM (default 10) limits the calls per minute;
 * EVAL_ONLY=articles or EVAL_ONLY=sentences runs one part.
 * Finished cases and the last table are kept in data/eval/news/results/<model>.jsonl and .txt: after a quota error, run
 * the same command again (the test then shows as skipped, not passed). A change of the prompts or the checks starts afresh.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { geminiFromEnv } from '../src/assistant/gemini';
import { createFetchText } from '../src/ingest/http';
import {
  articleInput, codeVersion, GOALS, northSouth, outcomesOf, paced, pageReader, PAGES_DIR, readCases, report, RESULTS_DIR, resultStore, runEval,
  score, sentenceInput,
} from './news-eval';

const PARTS = ['articles', 'sentences'];

describe.skipIf(!process.env.GEMINI_LIVE)('News agent accuracy, live', () => {
  it('publishes no wrong article and accepts enough incidents', { timeout: 2 * 3_600_000 }, async (ctx) => {
    const gemini = geminiFromEnv(process.env);
    if (!gemini) throw new Error('GEMINI_API_KEY is not set');
    const model = process.env.GEMINI_MODEL!.trim();
    const rpm = Number(process.env.EVAL_RPM || 10);
    if (!(rpm > 0)) throw new Error('EVAL_RPM must be a number above 0');
    const only = process.env.EVAL_ONLY || null;
    if (only !== null && !PARTS.includes(only)) throw new Error(`EVAL_ONLY must be one of ${PARTS.join(', ')}`);

    const isHoldout = process.env.EVAL_SET === 'holdout';
    const cases = readCases(isHoldout ? 'holdout' : 'cases');
    const articles = only === 'sentences' ? [] : cases.articles;
    const sentences = only === 'articles' ? [] : cases.sentences;
    const read = pageReader({ dir: PAGES_DIR, fetchText: createFetchText() });
    const network = await northSouth();
    const llm = paced(gemini, rpm);
    const file = join(RESULTS_DIR, model.replace(/[^\w.-]/g, '_') + (isHoldout ? '-holdout' : ''));
    const run = await runEval({
      llm,
      inputs: [...articles.map((c) => articleInput(c, read)), ...sentences.map((c) => sentenceInput(c, cases.sentencesPublishedAt))],
      network,
      store: resultStore(`${file}.jsonl`),
      version: codeVersion(network),
    });
    const out = report({ ...run, model, calls: llm.calls, articles, sentences });
    console.log(out);
    // Some reporters show the output of failed tests only.
    mkdirSync(RESULTS_DIR, { recursive: true });
    writeFileSync(`${file}.txt`, `${out}\n`);

    if (run.stopped) ctx.skip(`incomplete: ${run.left} cases left after ${run.stopped}`);
    // The goals are for the 30 cases; the held-out set is only reported.
    if (articles.length === 0 || isHoldout) return;
    const { rejectedPublished, accepted } = score(articles, outcomesOf(run.rows));
    expect(rejectedPublished, 'rejected articles published').toBeLessThanOrEqual(GOALS.rejectedPublished);
    expect(accepted, `incidents accepted within ${GOALS.maxKmError} km`).toBeGreaterThanOrEqual(GOALS.accepted);
  });
});
