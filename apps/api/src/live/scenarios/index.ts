import { buildHaiVan, type Scenario, type ScenarioInput } from './hai-van';

export type { Scenario, ScenarioInput, ScenarioStep } from './hai-van';

/** Scenario builders by id, for `POST /ops/scenario/start {id}`. */
const BUILDERS = { 'hai-van': buildHaiVan } as const;

export type ScenarioId = keyof typeof BUILDERS;

export const SCENARIO_IDS = Object.keys(BUILDERS) as ScenarioId[];

export function isScenarioId(id: string): id is ScenarioId {
  return Object.hasOwn(BUILDERS, id);
}

export function buildScenario(id: ScenarioId, input: ScenarioInput): Scenario {
  return BUILDERS[id](input);
}
