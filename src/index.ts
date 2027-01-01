import {planSystem} from './calculator.js'
import type {PlanCatalog, PlanOutcome} from './types.js'
import {validateScenario} from './validation.js'

export {planSystem} from './calculator.js'
export {DEMO_CATALOG} from './catalog.js'
export {PRESETS} from './presets.js'
export {validateScenario} from './validation.js'
export type {
  Appliance,
  Battery,
  PlanCatalog,
  PlanIssue,
  PlanOutcome,
  SolarPanel,
  SystemInput,
  SystemResults,
  ValidationResult,
} from './types.js'

/**
 * Validate an unknown scenario and compute planning results in one call.
 * Invalid input never produces results.
 */
export function plan(input: unknown, catalog: PlanCatalog): PlanOutcome {
  const validation = validateScenario(input, catalog)
  if (!validation.scenario) {
    return {ok: false, results: null, errors: validation.errors, warnings: validation.warnings}
  }
  const outcome = planSystem(validation.scenario, catalog)
  return {...outcome, warnings: [...validation.warnings, ...outcome.warnings]}
}
