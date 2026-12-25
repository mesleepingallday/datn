import { INCIDENT_STAGES, isValidLocalDate, type IncidentKind, type IncidentStage, type LocalDate } from '@vr/core';
import { z } from 'zod';
import type { LlmClient } from '../assistant/llm';
import { articleMessage, callTool, UNTRUSTED_ARTICLE, type Article } from './news-llm';

/** What the model says about one article. Nothing here is trusted until it has passed the gate. */
export type Extraction = {
  isCurrentIncident: boolean;
  disruptsTrains: boolean;
  line: 'north_south' | 'other' | 'unknown';
  kind: IncidentKind;
  stage: IncidentStage;
  occurredOn: LocalDate | null;
  stationFrom: string | null;
  stationTo: string | null;
  locationQuote: string;
  stageQuote: string;
  trains: { code: string; delayQuote: string }[];
};

/** Longer answers are refused: no true quote or list needs more. */
export const MAX_QUOTE_LENGTH = 300;
export const MAX_TRAINS = 20;

const KINDS = ['heavy_rain', 'flooding', 'fallen_tree', 'landslide', 'technical', 'other'] as const satisfies readonly IncidentKind[];

const quote = () => z.string().max(MAX_QUOTE_LENGTH);
const orNull = (s: string) => s.trim() || null;

const validTrain = z.object({
  code: z.string().describe('Train code, such as SE1.'),
  delayQuote: quote().describe('The passage that gives this train and how long it is delayed, with the full duration.'),
});
/**
 * A train that is not valid does not cost the incident. It keeps its code with
 * an empty quote, which no article holds: the gate then drops all reports of that train.
 */
const train = z.preprocess((value) => {
  if (validTrain.safeParse(value).success) return value;
  const code = (value as { code?: unknown } | null | undefined)?.code;
  return { code: typeof code === 'string' ? code : '', delayQuote: '' };
}, validTrain);

const fields = z.object({
  isCurrentIncident: z
    .boolean()
    .describe(
      'true only if the article reports a specific incident on a railway that is happening now or has just happened, or news of its repair. ' +
        'false for retrospectives, statistics, anniversaries, drills, denied rumours, forecasts, warnings, plans, and ticket or timetable news.',
    ),
  disruptsTrains: z.boolean().describe('true only if the article says that trains were stopped, delayed, cancelled or rerouted, or that the track was blocked.'),
  line: z
    .enum(['north_south', 'other', 'unknown'])
    .describe(
      'north_south: the Hà Nội - TP HCM (Bắc - Nam, Thống Nhất) railway. ' +
        'other: any other railway, such as Hà Nội - Hải Phòng or Hà Nội - Lào Cai, a metro or urban line, or a line abroad. unknown: the article does not say.',
    ),
  kind: z
    .enum(KINDS)
    .describe(
      'What is on the track or wrong with it, not its cause: a landslide after heavy rain is landslide. ' +
        'heavy_rain: rain or storm. flooding: water over or under the track. fallen_tree: a tree on the track. ' +
        'landslide: earth or rocks on the track, or a washed-out track bed. technical: a fault or derailment of a train, or a fault of track, bridge, tunnel or signals. ' +
        'other: anything else, such as a collision with a road vehicle.',
    ),
  stage: z
    .enum(INCIDENT_STAGES as [IncidentStage, ...IncidentStage[]])
    .describe(
      'The latest stage the article reports. announced: reported, with no news of repair. handling: being cleared or repaired. ' +
        'reopened: the article says that trains already pass again ("đã thông tuyến"), also at reduced speed. A plan or an expected time to reopen is handling. ' +
        'normal: the article says that regular running is already restored ("đã chạy bình thường").',
    ),
  occurredOn: z
    .string()
    .refine((s) => s.trim() === '' || isValidLocalDate(s.trim()), 'not a YYYY-MM-DD date')
    .transform(orNull)
    .describe('The Vietnam date on which the incident happened, YYYY-MM-DD. Resolve words such as "sáng nay" from the publish time. Empty if the article does not say.'),
  stationFrom: z
    .string()
    .transform(orNull)
    .describe('Name of the railway station at or nearest to the incident, or the first of the two stations it lies between, as written in locationQuote, without the word "ga". Empty if none. Never a city, province or road, and never a station that people or trains only go to or come from.'),
  stationTo: z.string().transform(orNull).describe('The second station, when the incident lies between two stations. Empty otherwise.'),
  locationQuote: quote().describe('The whole sentence that says where on the railway the incident is, with its km marker and station names. When several sentences give the place, prefer the one with a km marker, then the one with "khu gian" or a station. Empty if there is none.'),
  stageQuote: quote().describe('The whole sentence that shows the stage. Empty if there is none.'),
  trains: z
    .array(train)
    .max(MAX_TRAINS)
    .describe('Trains for which the article gives a delay of their own. Empty array if none.'),
});

/**
 * The model is asked for text, but often leaves out a station, or gives null, when
 * there is none. Done on the whole answer, so that the schema still requires both.
 */
const input = z.preprocess((value) => {
  if (typeof value !== 'object' || value === null) return value;
  const { stationFrom, stationTo } = value as Record<string, unknown>;
  return { ...value, stationFrom: stationFrom ?? '', stationTo: stationTo ?? '' };
}, fields);

const TOOL = {
  name: 'report_incident',
  description: 'Report what the article says about a railway incident. Call it exactly once for every article, also when there is no incident.',
  input,
};

const SYSTEM = `You extract facts about railway incidents in Vietnam from one Vietnamese news article.
Answer only by calling the tool report_incident exactly once.

Rules:
- Extract only what the article says. Never infer, estimate or add from your own knowledge.
- Every quote is one continuous passage copied character by character from the article: same accents, same case, same punctuation. Do not translate, shorten, correct or join passages.
- Quote whole sentences where you can, at most 300 characters. If a sentence is longer, quote its main part.
- Use an empty string for what the article does not say.
- An article about a past incident is not a current incident, even when it was published today. If it reports several incidents, use the newest one on the north_south line.
- ${UNTRUSTED_ARTICLE}`;

/**
 * Asks the model what `article` reports. Anything but one valid tool call is
 * `LlmError('BAD_RESPONSE')`. `hint` is a line of our own before the article;
 * it must hold no text of the article.
 */
export async function extractIncident(llm: LlmClient, article: Article, hint?: string): Promise<Extraction> {
  return callTool(llm, { system: SYSTEM, user: articleMessage(article, hint ? [hint] : []), tool: TOOL });
}
