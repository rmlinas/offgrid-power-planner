import {describe, expect, it} from 'vitest'
import {plan} from '../src/index.js'
import type {PlanCatalog, SystemInput} from '../src/types.js'

const catalog: PlanCatalog = {
  solarPanels: [{id: 'panel', model: 'Test panel', power_watts: 100}],
  batteries: [
    {
      id: 'battery',
      model: 'Test battery',
      capacity_ah: 100,
      voltage_v: 12,
      type: 'Test',
      max_dod: 1,
      efficiency_roundtrip: 1,
    },
  ],
}

const lossyCatalog: PlanCatalog = {
  solarPanels: catalog.solarPanels,
  batteries: [{...catalog.batteries[0], max_dod: 0.8, efficiency_roundtrip: 0.9}],
}

const scenario = (overrides: Partial<SystemInput> = {}): SystemInput => ({
  appliances: [{name: 'AC load', watts: 900, hours: 1, dutyCycle: 1}],
  autonomyDays: 1,
  solarHours: 5,
  systemVoltage: 12,
  inverterEfficiency: 0.5,
  solarSystemLosses: 0,
  tempFactor: 1,
  panelId: 'panel',
  batteryId: 'battery',
  ...overrides,
})

describe('AC/DC energy boundaries', () => {
  it('covers the 900 Wh counterexample with a sufficient bank and array', () => {
    const outcome = plan(scenario(), catalog)
    expect(outcome.ok).toBe(true)
    const r = outcome.results!
    expect(r.totalDailyWh).toBe(900)
    expect(r.dailyDcWh).toBe(1800)
    expect(r.dailyAh).toBe(150)
    expect(r.requiredBatteryAh).toBe(150)
    expect(r.numBatteries).toBe(2)
    expect(r.requiredSolarWatts).toBe(360)
    expect(r.numSolarPanels).toBe(4)
    expect(r.dailyProductionWh).toBe(2000)
    expect(r.bankUsableAcWh).toBe(1200)
    expect(r.dailyDeliveredAcWh).toBe(1000)
    expect(r.dailyDcWh * 0.5).toBe(900)
    expect(r.bankUsableAcWh).toBeGreaterThanOrEqual(900)
    expect(r.dailyDeliveredAcWh).toBeGreaterThanOrEqual(900)
  })

  it('rejects an undersized bank instead of approving it', () => {
    const outcome = plan(scenario({tempFactor: 0.1}), catalog)
    expect(outcome.ok).toBe(false)
    expect(outcome.results).toBeNull()
    expect(outcome.errors.some((error) => error.code === 'BATTERY_CAPACITY_INSUFFICIENT')).toBe(true)
  })

  it('conserves AC energy and increases DC sizing as inverter efficiency falls', () => {
    let previousDcWh = 0
    let previousBatteryAh = 0
    let previousSolarWatts = 0
    for (const inverterEfficiency of [1, 0.75, 0.5, 0.25]) {
      const outcome = plan(scenario({inverterEfficiency, solarSystemLosses: 0.2}), lossyCatalog)
      expect(outcome.ok).toBe(true)
      const r = outcome.results!
      const tolerance = 1e-9 * 900
      expect(r.dailyDcWh * inverterEfficiency).toBeCloseTo(900, 8)
      expect(r.dailyDeliveredAcWh + tolerance).toBeGreaterThanOrEqual(900)
      expect(r.bankUsableAcWh + tolerance).toBeGreaterThanOrEqual(900)
      expect(r.dailyDcWh).toBeGreaterThanOrEqual(previousDcWh)
      expect(r.requiredBatteryAh).toBeGreaterThanOrEqual(previousBatteryAh)
      expect(r.requiredSolarWatts).toBeGreaterThanOrEqual(previousSolarWatts)
      expect(r.requiredSolarWatts).toBeCloseTo(900 / inverterEfficiency / (0.9 * 5 * 0.8), 8)
      previousDcWh = r.dailyDcWh
      previousBatteryAh = r.requiredBatteryAh
      previousSolarWatts = r.requiredSolarWatts
    }
  })

  it('increases autonomy capacity without increasing daily solar demand', () => {
    let previousBatteryAh = 0
    let previousParallel = 0
    let expectedSolarWatts = 0
    for (const autonomyDays of [1, 2, 4]) {
      const outcome = plan(scenario({autonomyDays}), catalog)
      expect(outcome.ok).toBe(true)
      const r = outcome.results!
      const autonomyTolerance = 1e-9 * 900 * autonomyDays
      expect(r.bankUsableAcWh + autonomyTolerance).toBeGreaterThanOrEqual(900 * autonomyDays)
      expect(r.dailyDeliveredAcWh).toBeGreaterThanOrEqual(900)
      expect(r.requiredBatteryAh).toBeGreaterThanOrEqual(previousBatteryAh)
      expect(r.numParallelBatteries).toBeGreaterThanOrEqual(previousParallel)
      if (expectedSolarWatts === 0) expectedSolarWatts = r.requiredSolarWatts
      expect(r.requiredSolarWatts).toBeCloseTo(expectedSolarWatts, 10)
      previousBatteryAh = r.requiredBatteryAh
      previousParallel = r.numParallelBatteries
    }
  })

  it('applies battery round-trip efficiency once at the recharge boundary', () => {
    const ideal = plan(scenario(), catalog)
    const lossy = plan(scenario(), {
      ...catalog,
      batteries: [{...catalog.batteries[0], efficiency_roundtrip: 0.5}],
    })
    expect(ideal.ok).toBe(true)
    expect(lossy.ok).toBe(true)
    expect(lossy.results!.requiredBatteryAh).toBeCloseTo(ideal.results!.requiredBatteryAh, 10)
    expect(lossy.results!.bankUsableAcWh).toBeCloseTo(ideal.results!.bankUsableAcWh, 10)
    expect(lossy.results!.requiredSolarWatts).toBeCloseTo(ideal.results!.requiredSolarWatts * 2, 10)
    expect(lossy.results!.dailyProductionWh * 0.5 * 0.5).toBeGreaterThanOrEqual(900)
  })

  it('rejects non-finite DC energy at the lower efficiency boundary', () => {
    const outcome = plan(scenario({inverterEfficiency: Number.MIN_VALUE}), catalog)
    expect(outcome.ok).toBe(false)
    expect(outcome.results).toBeNull()
    expect(outcome.errors.some((error) => error.code === 'NON_FINITE_RESULT')).toBe(true)
  })
})
