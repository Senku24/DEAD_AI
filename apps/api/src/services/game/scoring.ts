import {
  CLUE_IDS,
  SUPPORTING_CLUE_IDS,
  type CaseReport,
  type CharacterId,
  type ClueId,
  type ScenarioDefinition,
} from '@dead-air/shared';
import { publicTimeline } from '../../scenarios/public-projection';

export interface ReportInput {
  scenario: ScenarioDefinition;
  selectedSuspectId: CharacterId | null;
  discovered: ClueId[];
  questioned: CharacterId[];
  startedAt: Date;
  endedAt: Date;
}

/** Deterministic outcome report. Counts and recap cover investigation clues only (not always-available ones). */
export function buildReport(input: ReportInput): CaseReport {
  const { scenario, selectedSuspectId, discovered, questioned, startedAt, endedAt } = input;
  const found = new Set<ClueId>(discovered);
  const investigation = scenario.clues.filter((c) => !c.alwaysAvailable).map((c) => c.id);
  const investigationSet = new Set<ClueId>(investigation);
  const recap = CLUE_IDS.filter((id) => found.has(id) && investigationSet.has(id)).map(
    (id) => scenario.recap[id],
  );
  const murdererId = scenario.solution.murdererId;

  return {
    outcome: selectedSuspectId === murdererId ? 'CASE_CLOSED' : 'CASE_UNSOLVED',
    selectedSuspectId,
    murdererId,
    cluesFound: investigation.filter((id) => found.has(id)).length,
    cluesTotal: investigation.length,
    supportingFound: SUPPORTING_CLUE_IDS.filter((id) => found.has(id)).length,
    supportingTotal: SUPPORTING_CLUE_IDS.length,
    suspectsQuestioned: new Set(questioned).size,
    durationSeconds: Math.round((endedAt.getTime() - startedAt.getTime()) / 1000),
    recap,
    timeline: publicTimeline(scenario, [...CLUE_IDS]),
  };
}

export function revealSections(scenario: ScenarioDefinition, correct: boolean): string[] {
  return [...(correct ? scenario.solution.revealCorrect : scenario.solution.revealIncorrect)];
}
