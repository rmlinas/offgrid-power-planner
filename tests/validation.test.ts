import {describe, expect, it} from 'vitest'
import {DEMO_CATALOG} from '../src/catalog.js'
import {plan} from '../src/index.js'
import {validateScenario} from '../src/validation.js'
import type {PlanCatalog} from '../src/types.js'

const validScenario = () => ({
  appliances: [{name: 'Lamp', watts: 10, hours: 5, dutyCycle: 1}],
  autonomyDays: 2,
  solarHours: 5,
  systemVoltage: 12,
  inverterEfficiency: 0.9,
  solarSystemLosses: 0.2,
  tempFactor: 1,
  panelId: 'demo-panel-100',
  batteryId: 'demo-batt-lifepo4-100-12',
})

function errorCodes(input: unknown, catalog: PlanCatalog = DEMO_CATALOG): string[] {
  return validateScenario(input, catalog).errors.map((error) => error.code)
}

describe('scenario validation', () => {
  it('accepts a valid scenario', () => {
    const result = validateScenario(validScenario(), DEMO_CATALOG)
    expect(result.errors).toHaveLength(0)
    expect(result.scenario).not.toBeNull()
  })

  it('rejects non-object input', () => {
    expect(errorCodes('nope')).toContain('INVALID_INPUT')
    expect(errorCodes(null)).toContain('INVALID_INPUT')
  })

  it('rejects malformed appliances', () => {
    expect(errorCodes({...validScenario(), appliances: 'none'})).toContain('INVALID_APPLIANCES')
    expect(
      errorCodes({...validScenario(), appliances: [{name: '', watts: 10, hours: 1, dutyCycle: 1}]}),
    ).toContain('INVALID_APPLIANCE_NAME')
    expect(
      errorCodes({...validScenario(), appliances: [{name: 'X', watts: -5, hours: 1, dutyCycle: 1}]}),
    ).toContain('INVALID_WATTS')
    expect(
      errorCodes({...validScenario(), appliances: [{name: 'X', watts: 10, hours: 25, dutyCycle: 1}]}),
    ).toContain('INVALID_HOURS')
    expect(
      errorCodes({...validScenario(), appliances: [{name: 'X', watts: 10, hours: 1, dutyCycle: 1.5}]}),
    ).toContain('INVALID_DUTY_CYCLE')
    expect(
      errorCodes({...validScenario(), appliances: [{name: 'X', watts: 10, hours: 1, dutyCycle: 1, surgeWatts: -5}]}),
    ).toContain('INVALID_SURGE_WATTS')
    expect(
      errorCodes({...validScenario(), appliances: [{name: 'X', watts: 10, hours: 1, dutyCycle: 1, powerFactor: 0}]}),
    ).toContain('INVALID_POWER_FACTOR')
    expect(
      errorCodes({...validScenario(), appliances: [{name: 'X', watts: 10, hours: 1, dutyCycle: 1, powerFactor: 1.5}]}),
    ).toContain('INVALID_POWER_FACTOR')
  })

  it('bounds the appliance array before calculation', () => {
    const appliances = Array.from({length: 1001}, () => ({name: 'Lamp', watts: 10, hours: 1, dutyCycle: 1}))
    expect(errorCodes({...validScenario(), appliances})).toContain('TOO_MANY_APPLIANCES')
  })

  it('rejects out-of-range numeric parameters', () => {
    expect(errorCodes({...validScenario(), autonomyDays: 0})).toContain('INVALID_autonomyDays')
    expect(errorCodes({...validScenario(), solarHours: 0})).toContain('INVALID_solarHours')
    expect(errorCodes({...validScenario(), solarHours: 25})).toContain('INVALID_solarHours')
    expect(errorCodes({...validScenario(), systemVoltage: -12})).toContain('INVALID_systemVoltage')
    expect(errorCodes({...validScenario(), inverterEfficiency: 0})).toContain('INVALID_inverterEfficiency')
    expect(errorCodes({...validScenario(), inverterEfficiency: 1.5})).toContain('INVALID_inverterEfficiency')
    expect(errorCodes({...validScenario(), solarSystemLosses: 1})).toContain('INVALID_solarSystemLosses')
    expect(errorCodes({...validScenario(), solarSystemLosses: -0.1})).toContain('INVALID_solarSystemLosses')
    expect(errorCodes({...validScenario(), tempFactor: 0})).toContain('INVALID_tempFactor')
    expect(errorCodes({...validScenario(), solarHours: 'five'})).toContain('INVALID_solarHours')
  })

  it('rejects unknown component references', () => {
    expect(errorCodes({...validScenario(), panelId: 'no-such-panel'})).toContain('UNKNOWN_PANEL')
    expect(errorCodes({...validScenario(), batteryId: 'no-such-battery'})).toContain('UNKNOWN_BATTERY')
  })

  it('rejects system voltage below the battery voltage', () => {
    const codes = errorCodes({...validScenario(), systemVoltage: 12, batteryId: 'demo-batt-lifepo4-100-48'})
    expect(codes).toContain('VOLTAGE_BELOW_BATTERY')
  })

  it('rejects a non-integer battery series voltage instead of rounding it up', () => {
    const result = validateScenario({...validScenario(), systemVoltage: 18}, DEMO_CATALOG)
    expect(result.scenario).toBeNull()
    expect(result.errors.some((error) => error.code === 'VOLTAGE_NOT_MULTIPLE')).toBe(true)
    const outcome = plan({...validScenario(), systemVoltage: 18}, DEMO_CATALOG)
    expect(outcome.ok).toBe(false)
    expect(outcome.results).toBeNull()
  })

  it('rejects large non-integral voltage ratios', () => {
    expect(errorCodes({...validScenario(), systemVoltage: 1e15})).toContain('VOLTAGE_NOT_MULTIPLE')
  })

  it('accepts only battery banks whose series voltage matches the system', () => {
    for (const systemVoltage of [12, 24, 48]) {
      const scenario = {...validScenario(), systemVoltage}
      expect(validateScenario(scenario, DEMO_CATALOG).errors).toHaveLength(0)
      const outcome = plan(scenario, DEMO_CATALOG)
      expect(outcome.ok).toBe(true)
      expect(outcome.results!.numSeriesBatteries * 12).toBe(systemVoltage)
    }
  })

  it('warns about unusually high solar hours', () => {
    const result = validateScenario({...validScenario(), solarHours: 13}, DEMO_CATALOG)
    expect(result.errors).toHaveLength(0)
    expect(result.warnings.some((warning) => warning.code === 'HIGH_SOLAR_HOURS')).toBe(true)
  })

  it('rejects invalid catalog entries', () => {
    const brokenCatalog: PlanCatalog = {
      solarPanels: [{id: 'p', model: 'P', power_watts: 0}],
      batteries: [
        {
          id: 'b',
          model: 'B',
          capacity_ah: 100,
          voltage_v: 12,
          type: 'X',
          max_dod: 1.5,
          efficiency_roundtrip: 0.9,
        },
      ],
    }
    const scenario = {...validScenario(), panelId: 'p', batteryId: 'b'}
    const codes = errorCodes(scenario, brokenCatalog)
    expect(codes).toContain('INVALID_CATALOG_PANEL')
    expect(codes).toContain('INVALID_CATALOG_BATTERY')
  })

  it('rejects non-finite calculation results', () => {
    const hugeLoad = plan(
      {
        ...validScenario(),
        appliances: [{name: 'X', watts: 1e308, hours: 24, dutyCycle: 1}],
      },
      DEMO_CATALOG,
    )
    expect(hugeLoad.ok).toBe(false)
    expect(hugeLoad.results).toBeNull()
    expect(hugeLoad.errors.some((error) => error.code === 'NON_FINITE_RESULT')).toBe(true)

    const tinySolarHours = plan({...validScenario(), solarHours: 5e-324}, DEMO_CATALOG)
    expect(tinySolarHours.ok).toBe(false)
    expect(tinySolarHours.results).toBeNull()
    expect(tinySolarHours.errors.some((error) => error.code === 'NON_FINITE_RESULT')).toBe(true)
  })

  it('rejects unsafe component counts even when intermediate values are finite', () => {
    const outcome = plan(
      {
        ...validScenario(),
        appliances: [{name: 'X', watts: 1e12, hours: 24, dutyCycle: 1}],
        autonomyDays: 1e12,
        tempFactor: 1e12,
      },
      DEMO_CATALOG,
    )
    expect(outcome.ok).toBe(false)
    expect(outcome.results).toBeNull()
    expect(outcome.errors.some((error) => error.code === 'UNSAFE_COUNT')).toBe(true)
  })

  it('collects multiple errors together', () => {
    const codes = errorCodes({
      ...validScenario(),
      appliances: [{name: 'X', watts: -5, hours: 1, dutyCycle: 1}],
      panelId: 'missing',
    })
    expect(codes).toContain('INVALID_WATTS')
    expect(codes).toContain('UNKNOWN_PANEL')
    expect(codes.length).toBeGreaterThanOrEqual(2)
  })

  it('plan() returns no results on invalid input', () => {
    const outcome = plan({appliances: []}, DEMO_CATALOG)
    expect(outcome.ok).toBe(false)
    expect(outcome.results).toBeNull()
    expect(outcome.errors.length).toBeGreaterThan(0)
  })
})
