import type { LlmClient } from '../assistant/llm';
import { extractIncident, type Extraction } from './news-extract';
import { gate, type GateInput, type IncidentDraft, type QuoteProblem } from './news-gate';
import type { Article } from './news-llm';
import { verifyDraft } from './news-verify';

/** The most questions `readNews` asks about one article: to extract, to extract again, and to verify. */
export const MAX_CALLS_PER_ARTICLE = 3;

const AGAIN = 'If another sentence of the article does, quote that one; if none does, answer the same.';
/** What the model is told before its second try. Our own words only: nothing here may come from the article. */
const HINTS: Record<QuoteProblem, string> = {
  location_not_found: `The text in locationQuote is not in the article word for word. If a sentence of the article gives the place of the incident, copy it exactly; if none does, answer the same.`,
  no_place: `The sentence in locationQuote gives neither a km marker nor a station as the place. ${AGAIN}`,
  other_line_place: `The sentence in locationQuote gives a place on another railway line. If another sentence of the article gives the place of an incident on the Hà Nội - TP HCM line itself, quote that one; if none does, answer the same.`,
  unclear_place: `The sentence in locationQuote does not give one clear place on the railway: it has several places, a road, or a km marker that does not fit the station. If another sentence of the article gives one clear place, quote that one; if none does, answer the same.`,
  stage_not_found: `The text in stageQuote is not in the article word for word. If a sentence of the article shows the stage, copy it exactly; if none does, answer the same.`,
  not_open: `The sentence in stageQuote does not clearly say that trains already pass again, fully and at a time before the article was published. ${AGAIN}`,
  stage_elsewhere: `The sentence in stageQuote names another place than the sentence in locationQuote. If other sentences of the article give the place and the stage of one and the same incident, quote those; if none does, answer the same.`,
};

/** `reason` is why the article may not be published, null when it may. `draft` is null when the gate refused. */
export type NewsReading = { extraction: Extraction; draft: IncidentDraft | null; reason: string | null };

/**
 * Reads one article: extract, check in code, and check again with a second
 * reading. When a quote was a poor choice, the extraction is asked for once
 * more; that answer replaces the first and goes through the same checks. Null
 * when told to stop between two questions.
 */
export async function readNews(
  llm: LlmClient,
  article: Article,
  { now, stopping = () => false, ...network }: Omit<GateInput, 'extraction' | 'articleText' | 'publishedAt' | 'now'> & { now: () => Date; stopping?: (() => boolean) | undefined },
): Promise<NewsReading | null> {
  const check = (extraction: Extraction) =>
    gate({ ...network, extraction, articleText: `${article.title}\n${article.text}`, publishedAt: article.publishedAt, now: now() });

  let extraction = await extractIncident(llm, article);
  let verdict = check(extraction);
  // The article tells of an event on another line. A station of ours in it proves little then, and the line that is open may be the other.
  const strictLine = !verdict.ok && verdict.problems.includes('other_line_place');
  if (!verdict.ok && verdict.problems.length > 0) {
    if (stopping()) return null;
    extraction = await extractIncident(llm, article, verdict.problems.map((p) => HINTS[p]).join(' '));
    verdict = check(extraction);
  }
  if (!verdict.ok) return { extraction, draft: null, reason: verdict.reason };

  const { draft } = verdict;
  if (strictLine && (draft.stage === 'reopened' || draft.stage === 'normal')) return { extraction, draft: null, reason: 'other_line' };

  if (stopping()) return null;
  const { confirmed, failed, delaysConfirmed } = await verifyDraft(llm, { ...article, now: now(), draft, trainCodes: network.trainCodes, strictLine });
  return {
    extraction,
    draft: delaysConfirmed ? draft : { ...draft, delays: [] },
    reason: confirmed ? null : `not_confirmed:${failed.join(',')}`,
  };
}
