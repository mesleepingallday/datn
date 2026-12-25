import { formatVnLocal, kmLabel, normalizeTrainCode, type IncidentKind, type IncidentStage } from '@vr/core';
import { z } from 'zod';
import type { LlmClient } from '../assistant/llm';
import type { IncidentDraft } from './news-gate';
import { articleMessage, callTool, UNTRUSTED_ARTICLE, type Article } from './news-llm';
import { cleanText, TRAIN_PREFIXES } from './news-text';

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

/** Announced and handling read the same: an article that tells of no repair would refute one in the claim. */
const EFFECT: Record<IncidentStage, string> = {
  announced: 'is blocking or delaying trains now.',
  handling: 'is blocking or delaying trains now.',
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

const TRAIN = new RegExp(`(?<![\\p{L}\\d])(?:${TRAIN_PREFIXES.join('|')}) ?\\d{1,2}(?![\\p{L}\\d])`, 'gu');

/** The main-line trains named in `text`; none when it names a train of another line too, as the event may be there. */
function mainLineTrains(text: string, trainCodes: ReadonlySet<string>): string[] {
  const named = [...new Set((cleanText(text).match(TRAIN) ?? []).map(normalizeTrainCode))];
  return named.every((code) => trainCodes.has(code)) ? named : [];
}

const answer = (question: string) => z.enum(['yes', 'no', 'unclear']).describe(question);

const QUESTIONS = {
  happened: answer(
    'Did an event of the kind in the claim really happen? no for a forecast, warning, drill, rumour, denial, plan or hypothetical case, or for an event of another kind.',
  ),
  current: answer(
    'Is it going on now, or did it end within the last 24 hours? yes also for an event of the day of publication that is already over. no for past news: a retrospective, a trial or investigation, an anniversary, or an event that was over more than a day ago.',
  ),
  trains_affected: answer('Does the article say that this event stopped, delayed, cancelled or rerouted trains, or blocked the track? no if trains ran as usual.'),
  at_place: answer(
    'Does the article say that the event itself happened at, or close to, the place in the claim? no if that is only where passengers were taken, waited or changed to buses, ' +
      'where a train was held, or where a train came from or was going.',
  ),
};
/** For a claim that the line is open: the news is then the reopening, not the event. */
const REOPENED_NOW = answer(
  'Did trains pass again on the day of publication or the day before? yes also when the event itself is over, or began many days earlier. ' +
    'no for past news: a retrospective, a trial or investigation, an anniversary, or a reopening that is older than that.',
);
/** For a claim that the line is closed: an article that reports the event rarely adds that trains still wait. */
const STILL_CLOSED = answer(
  'Going by the latest news in the article, is the line still blocked, or are trains still stopped, held back or delayed by this event? ' +
    'yes also when the article reports the event and says nothing of trains passing again. no if it says that trains already pass again or run normally.',
);
/** For a claim that it is open: one thing to judge in each, as a wrong "open" does the most harm. */
const OPEN_QUESTIONS = {
  already_open: answer(
    'Does the article say that trains could already pass again when the article was published? no if it is planned, expected, being worked on, or set for a time later than the publish time.',
  ),
  fully_open: answer('Is the line open again for all trains at that place? yes also when trains pass at a reduced speed. no if it is open only in part, on one track only, for a while, or for only some trains, such as freight or rescue trains.'),
  still_open: answer('Is it still open by the latest news in the article? yes if the article tells of nothing after the reopening. no if the line was closed again or trains were stopped again since.'),
  same_place: answer(
    'Is the place that the article says is open again the place of the event in the claim, and is it the end of that same event? no if the article tells of the reopening of another place, another line or a road, or after an earlier event.',
  ),
};
const MAIN_LINE_STRICT = answer(
  'Is it on the Hà Nội–Sài Gòn (North–South) railway at the place in the claim? no for a road, a street, a metro, a branch or other railway line, another place, or another country.',
);
/** Short reports rarely name the line, so the model is told what the code knows. */
const mainLineKnown = (known: string) => answer(
  `Is it on the Hà Nội–Sài Gòn (North–South) railway at the place in the claim? It is a known fact that ${known} belong to this railway, ` +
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
- Where a question says when to answer yes or no, do that. Otherwise: yes only if the article clearly says so. no if it says otherwise. unclear if it does not say or can be read in two ways.
- Compare dates and times in the article with the publish time and the time now.
- ${UNTRUSTED_ARTICLE}`;

/**
 * Whether the article supports `draft`. `failed` names the questions about the
 * incident not answered with yes. The delays are judged apart: they may be
 * dropped and the incident kept. `delaysConfirmed` is false when there are none.
 * `trainCodes` are the trains of the main line. With `strictLine` the model is
 * not told what is known of the line.
 */
export async function verifyDraft(
  llm: LlmClient,
  { title, text, publishedAt, now, draft, trainCodes, strictLine = false }: Article & { now: Date; draft: IncidentDraft; trainCodes: ReadonlySet<string>; strictLine?: boolean },
): Promise<{ confirmed: boolean; failed: string[]; delaysConfirmed: boolean }> {
  const trains = mainLineTrains(`${title}\n${text}`, trainCodes);
  const isOpen = draft.stage === 'reopened' || draft.stage === 'normal';
  // The name of a small station alone may be that of another place.
  const known = [isOnlyKm(draft) || draft.smallStations ? '' : 'the stations named in the claim', trains.length > 0 ? `the trains ${trains.join(', ')}` : ''].filter(Boolean);
  const incident = z.object({
    ...QUESTIONS,
    main_line: known.length > 0 && !strictLine ? mainLineKnown(known.join(' and ')) : MAIN_LINE_STRICT,
    ...(isOpen ? { current: REOPENED_NOW, ...OPEN_QUESTIONS } : { stage_correct: STILL_CLOSED }),
  });
  const input = draft.delays.length > 0 ? incident.extend({ delays_correct: DELAYS }) : incident;
  const answers = await callTool(llm, {
    system: SYSTEM,
    user: articleMessage({ title, text, publishedAt }, [`Claim: ${claimOf(draft)}`, `Now (Vietnam time): ${formatVnLocal(now)}`]),
    tool: { name: 'check_report', description: 'Give the result of checking the claim against the article. Call it exactly once.', input },
  });
  const failed = incident.keyof().options.filter((question) => answers[question] !== 'yes');
  return { confirmed: failed.length === 0, failed, delaysConfirmed: 'delays_correct' in answers && answers.delays_correct === 'yes' };
}
