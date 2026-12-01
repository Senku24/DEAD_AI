import { listScenarioKeys, validateAllScenarios } from '../apps/api/src/scenarios/registry';

validateAllScenarios();
for (const key of listScenarioKeys()) console.log(`Scenario ${key} OK`);
