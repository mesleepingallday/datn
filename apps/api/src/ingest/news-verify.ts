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

/** The kinds as the first reading defines them. A comma ends those that would run into the place. */
const KIND: Record<IncidentKind, string> = {
  heavy_rain: 'Heavy rain or a storm',
  flooding: 'Water over or under the track',
  fallen_tree: 'A fallen tree',
  landslide: 'A landslide, rockfall or washed-out track bed',
  technical: 'A derailment, or a fault of a train, the track, a bridge, a tunnel or the signals,',
  other: 'An incident of another kind, such as a collision with a road vehicle,',
};

const EFFECT: Record<IncidentStage, string> = {
  announced: 'is blocking or delaying trains now.',
  handling: 'is blocking or delaying trains now; it is being cleared or repaired.',
  reopened: 'blocked or delayed trains; trains can pass again now.',
  normal: 'blocked or delayed trains; regular running is restored now.',
};

/** Whether the place is a km marker alone, with no station. */
const isOnlyKm = (draft: IncidentDraft): boolean => draft.placeEn.startsWith('Km ');

/** What publishing `draft` would tell passengers, in plain English sentences. */
export function claimOf(draft: IncidentDraft): string {
  const { kind, stage, km, kmEnd, kmReported, placeEn, delays } = draft;
  let place = placeEn;
  if (isOnlyKm(draft)) place = `at ${placeEn}`;
  // A km computed from the stations is not something the article could confirm.
  else if (kmReported) place = `at ${kmLabel(km)}${kmEnd === null ? '' : ` – ${kmLabel(kmEnd)}`}, ${placeEn}`;
  const late = delays.map(({ trainCode, delayMin }) => ` Train ${trainCode} is ${delayMin} minutes late.`);
  return `${KIND[kind]} ${place} on the Hà Nội–Sài Gòn main line ${EFFECT[stage]}${late.join('')}`;
}

/** SE trains run on the main line only. */
const SE_TRAIN = /(?<![\p{L}\d])SE ?\d{1,2}(?!\d)/u;

const answer = (question: string) => z.enum(['yes', 'no', 'unclear']).describe(question);

const QUESTIONS = {
  happened: answer(
    'Did an event of the kind in the claim really happen? no for a forecast, warning, drill, rumour, denial, plan or hypothetical case, or for an event of another kind.',
  ),
  current: answer(
    'Is it going on now, or did it end within the last 24 hours? no for past news: a retrospective, a trial or investigation, an anniversary, or an event that was over more than a day ago.',
  ),
  trains_affected: answer('Does the article say that this event stopped, delayed, cancelled or rerouted trains, or blocked the track? no if trains ran as usual.'),
  stage_correct: answer(
    'Is what the claim says of the state of the line true now, for the whole line at that place? If it says that trains can pass again or that regular running is restored, ' +
      'the article must say that this has already happened, and fully: no if it is planned, expected, partial, on one track only, or undone since.',
  ),
};
const MAIN_LINE_STRICT = answer(
  'Is it on the Hà Nội–Sài Gòn (North–South) railway at the place in the claim? no for a road, a street, a metro, a branch or other railway line, another place, or another country.',
);
/** Short reports rarely name the line, so the model is told what the code knows. */
const MAIN_LINE_KNOWN = answer(
  'Is it on the Hà Nội–Sài Gòn (North–South) railway at the place in the claim? It is a known fact that SE trains and the stations named in the claim belong to this railway, ' +
    'so the article need not name the line: answer yes unless the article points to a road, a street, a metro, another railway line, another place or another country. In that case answer no.',
);
const DELAYS = answer(
  'Is every train delay in the claim what the article says of that train today? no if a delay is only expected, a range, of another day, or of another train.',
);

const SYSTEM = `You check a claim about a railway incident in Vietnam against one Vietnamese news article. Passengers will read the claim, so a false one does harm.
Answer only by calling the tool check_report exactly once.

Rules:
- Try to refute the claim. Look for every reason in the article why it could be false, outdated, or about something else.
- Answer each question on its own, from the article and the known facts given in the question. Do not fill gaps from your own knowledge.
- yes only if the article clearly says so. no if it says otherwise. unclear if it does not say or can be read in two ways.
- Compare dates and times in the article with the publish time and the time now.
- ${UNTRUSTED_ARTICLE}`;

/**
 * Whether the article supports `draft`. `failed` names the questions about the
 * incident not answered with yes. The delays are judged apart: they may be
 * dropped and the incident kept. `delaysConfirmed` is false when there are none.
 */
export async function verifyDraft(
  llm: LlmClient,
  { title, text, publishedAt, now, draft }: { title: string; text: string; publishedAt: Date; now: Date; draft: IncidentDraft },
): Promise<{ confirmed: boolean; failed: string[]; delaysConfirmed: boolean }> {
  const isLineKnown = !isOnlyKm(draft) || SE_TRAIN.test(`${title}\n${text}`);
  const incident = z.object({ ...QUESTIONS, main_line: isLineKnown ? MAIN_LINE_KNOWN : MAIN_LINE_STRICT });
  const input = draft.delays.length > 0 ? incident.extend({ delays_correct: DELAYS }) : incident;
  const answers = await callTool(llm, {
    system: SYSTEM,
    user: articleMessage({ title, text, publishedAt }, [`Claim: ${claimOf(draft)}`, `Now (Vietnam time): ${formatVnLocal(now)}`]),
    tool: { name: 'check_report', description: 'Give the result of checking the claim against the article. Call it exactly once.', input },
  });
  const failed = incident.keyof().options.filter((question) => answers[question] !== 'yes');
  return { confirmed: failed.length === 0, failed, delaysConfirmed: 'delays_correct' in answers && answers.delays_correct === 'yes' };
}
