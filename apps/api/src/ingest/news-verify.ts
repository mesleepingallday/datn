import { formatVnLocal, kmLabel, type IncidentKind, type IncidentStage } from '@vr/core';
import { z } from 'zod';
import type { LlmClient } from '../assistant/llm';
import type { IncidentDraft } from './news-gate';
import { articleMessage, callTool, UNTRUSTED_ARTICLE } from './news-llm';

/**
 * A second, independent reading of an article before it is published. The model
 * sees the draft as a plain claim, not what the first reading answered, and is
 * asked to refute it.
 */

const KIND: Record<IncidentKind, string> = {
  heavy_rain: 'Heavy rain',
  flooding: 'Flooding',
  fallen_tree: 'A fallen tree',
  landslide: 'A landslide',
  technical: 'A technical fault or derailment',
  other: 'An incident',
};

const EFFECT: Record<IncidentStage, string> = {
  announced: 'is blocking or delaying trains now.',
  handling: 'is blocking or delaying trains now; it is being cleared or repaired.',
  reopened: 'blocked or delayed trains; trains can pass again now.',
  normal: 'blocked or delayed trains; regular running is restored now.',
};

/** What publishing `draft` would tell passengers, as one English sentence. */
export function claimOf(draft: IncidentDraft): string {
  const { kind, stage, km, kmEnd, placeEn } = draft;
  // Without a station the place is the km itself. A km range beside a station is computed, not reported.
  let place = placeEn;
  if (placeEn.startsWith('Km ')) place = `at ${placeEn}`;
  else if (kmEnd === null) place = `at ${kmLabel(km)}, ${placeEn}`;
  return `${KIND[kind]} ${place} on the Hà Nội–Sài Gòn main line ${EFFECT[stage]}`;
}

const answer = (question: string) => z.enum(['yes', 'no', 'unclear']).describe(question);

const input = z.object({
  happened: answer('Did the event really happen? no for a forecast, warning, drill, rumour, denial, plan or hypothetical case.'),
  current: answer('Is it going on now, or did it end today? no for past news: a retrospective, a trial or investigation, an anniversary, or an event of an earlier day that is over.'),
  main_line: answer('Is it on the Hà Nội–Sài Gòn (North–South) railway at the place in the claim? no for a road, a street, a metro, a branch or other railway line, another place, or another country.'),
  trains_affected: answer('Does the article say that this event stopped, delayed, cancelled or rerouted trains, or blocked the track? no if trains ran as usual.'),
  stage_correct: answer(
    'Is the last part of the claim true now for the whole line at that place? If it says that trains can pass again or that regular running is restored, ' +
      'the article must say that this has already happened, and fully: no if it is planned, expected, partial, on one track only, or undone since.',
  ),
});

const TOOL = {
  name: 'check_report',
  description: 'Give the result of checking the claim against the article. Call it exactly once.',
  input,
};

const SYSTEM = `You check a claim about a railway incident in Vietnam against one Vietnamese news article. Passengers will read the claim, so a false one does harm.
Answer only by calling the tool check_report exactly once.

Rules:
- Try to refute the claim. Look for every reason in the article why it could be false, outdated, or about something else.
- Answer each question on its own, from the article only. Do not use your own knowledge to fill gaps.
- yes only if the article clearly says so. no if it says otherwise. unclear if it does not say or can be read in two ways.
- Compare dates and times in the article with the publish time and the time now.
- ${UNTRUSTED_ARTICLE}`;

/** Whether the article supports `draft`. `failed` names the questions not answered with yes. */
export async function verifyDraft(
  llm: LlmClient,
  { title, text, publishedAt, now, draft }: { title: string; text: string; publishedAt: Date; now: Date; draft: IncidentDraft },
): Promise<{ confirmed: boolean; failed: string[] }> {
  const user = articleMessage({ title, text, publishedAt }, [`Claim: ${claimOf(draft)}`, `Now (Vietnam time): ${formatVnLocal(now)}`]);
  const answers = await callTool(llm, { system: SYSTEM, user, tool: TOOL });
  const failed = input.keyof().options.filter((question) => answers[question] !== 'yes');
  return { confirmed: failed.length === 0, failed };
}
