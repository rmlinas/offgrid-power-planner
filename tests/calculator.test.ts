import {describe, expect, it} from 'vitest'
import {DEMO_CATALOG} from '../src/catalog.js'
import {planSystem} from '../src/calculator.js'
import {plan} from '../src/index.js'
import type {SystemInput} from '../src/types.js'

const baseScenario = (): SystemInput => ({
  appliances: [
    {name: 'LED Lights', watts: 10, hours: 6, dutyCycle: 1},
    {name: 'Laptop', watts: 60, hours: 4, dutyCycle: 1},
    {name: 'Mini Fridge', watts: 50, hours: 24, dutyCycle: 0.33, surgeWatts: 150},
  ],
  autonomyDays: 2,
  solarHours: 5,
  systemVoltage: 12,
  inverterEfficiency: 0.9,
  solarSystemLosses: 0.2,
  tempFactor: 1,
  panelId: 'demo-panel-100',
  batteryId: 'demo-batt-lifepo4-100-12',
})

describe('planning formulas (hand-computed expectations)', () => {
  it('computes every result field from the documented formulas', () => {
    const outcome = planSystem(baseScenario(), DEMO_CATALOG)
    expect(outcome.ok).toBe(true)
    const r = outcome.results
    expect(r).not.toBeNull()
    expect(r!.totalDailyWh).toBeCloseTo(696, 10)
    expect(r!.averageLoadWatts).toBeCloseTo(696 / 24, 10)
    expect(r!.dailyDcWh).toBeCloseTo(696 / 0.9, 10)
    expect(r!.dailyAh).toBeCloseTo(696 / 0.9 / 12, 10)
    expect(r!.requiredSolarWatts).toBeCloseTo(696 / 0.9 / (0.98 * 5 * 0.8), 10)
    expect(r!.requiredBatteryAh).toBeCloseTo((696 / 0.9 / 12) * 2 / 0.85, 10)
    expect(r!.requiredBatteryKWh).toBeCloseTo((696 / 0.9 / 12) * 2 / 0.85 * 12 / 1000, 10)
    expect(r!.numSeriesBatteries).toBe(1)
    expect(r!.numParallelBatteries).toBe(2)
    expect(r!.numBatteries).toBe(2)
    expect(r!.numSolarPanels).toBe(2)
    expect(r!.continuousLoadWatts).toBe(120)
    expect(r!.maxSurgeWatts).toBe(220)
    expect(r!.requiredInverterWatts).toBe(220)
    expect(r!.requiredInverterInputWatts).toBeCloseTo(220 / 0.9, 10)
    expect(r!.requiredInverterVa).toBe(220)
    expect(r!.requiredChargeControllerAmps).toBeCloseTo((200 / 12) * 1.25, 10)
    expect(r!.dailyProductionWh).toBeCloseTo(800, 10)
    expect(r!.dailyDeliveredAcWh).toBeCloseTo(800 * 0.98 * 0.9, 10)
    expect(r!.bankUsableAcWh).toBeCloseTo(2 * 100 * 12 * 0.85 * 0.9, 10)
  })

  it('refers amp-hours and battery energy to system voltage, not battery voltage', () => {
    const at12V = planSystem(baseScenario(), DEMO_CATALOG).results!
    const scenario24V = {...baseScenario(), systemVoltage: 24}
    const at24V = planSystem(scenario24V, DEMO_CATALOG).results!
    expect(at24V.dailyDcWh).toBeCloseTo(at12V.dailyDcWh, 10)
    expect(at24V.dailyAh).toBeCloseTo(at12V.dailyAh / 2, 10)
    expect(at12V.dailyAh).toBeCloseTo(696 / 0.9 / 12, 10)
    expect(at24V.numSeriesBatteries).toBe(2)
    expect(at12V.numSeriesBatteries).toBe(1)
    expect(at24V.requiredBatteryKWh).toBeCloseTo(at12V.requiredBatteryKWh, 10)
    expect(at24V.bankUsableAcWh).toBeCloseTo(at12V.bankUsableAcWh, 10)
    expect(at24V.numBatteries).toBe(2)
  })

  it('uses normal running power when it exceeds the surge', () => {
    const scenario = baseScenario()
    scenario.appliances = [{name: 'Heater', watts: 100, hours: 1, dutyCycle: 1}]
    const r = planSystem(scenario, DEMO_CATALOG).results!
    expect(r.continuousLoadWatts).toBe(100)
    expect(r.maxSurgeWatts).toBe(100)
    expect(r.requiredInverterWatts).toBe(100)
    expect(r.requiredInverterInputWatts).toBeCloseTo(100 / 0.9, 10)
  })

  it('does not reduce inverter capacity by duty cycle', () => {
    const scenario = baseScenario()
    scenario.appliances = [{name: 'Intermittent load', watts: 1000, hours: 1, dutyCycle: 0.1}]
    const outcome = plan(scenario, DEMO_CATALOG)
    expect(outcome.ok).toBe(true)
    const r = outcome.results!
    expect(r.totalDailyWh).toBeCloseTo(100, 10)
    expect(r.averageLoadWatts).toBeCloseTo(100 / 24, 10)
    expect(r.continuousLoadWatts).toBe(1000)
    expect(r.maxSurgeWatts).toBe(1000)
    expect(r.requiredInverterWatts).toBe(1000)
    expect(r.requiredInverterInputWatts).toBeCloseTo(1000 / 0.9, 10)
  })

  it('includes other running loads in a coincident surge bound', () => {
    const scenario = baseScenario()
    scenario.appliances = [
      {name: 'Running load', watts: 500, hours: 1, dutyCycle: 1},
      {name: 'Motor', watts: 100, hours: 1, dutyCycle: 1, surgeWatts: 1000},
    ]
    const r = planSystem(scenario, DEMO_CATALOG).results!
    expect(r.continuousLoadWatts).toBe(600)
    expect(r.maxSurgeWatts).toBe(1500)
    expect(r.requiredInverterWatts).toBe(1500)
  })

  it('separates AC real power, apparent power and DC input power', () => {
    const scenario = baseScenario()
    scenario.appliances = [
      {name: 'Motor', watts: 100, hours: 1, dutyCycle: 1, surgeWatts: 200, powerFactor: 0.5},
    ]
    const r = planSystem(scenario, DEMO_CATALOG).results!
    expect(r.requiredInverterWatts).toBe(200)
    expect(r.requiredInverterVa).toBe(400)
    expect(r.requiredInverterInputWatts).toBeCloseTo(200 / 0.9, 10)
  })

  it('returns zero results with a warning for an empty appliance list', () => {
    const scenario = baseScenario()
    scenario.appliances = []
    const outcome = planSystem(scenario, DEMO_CATALOG)
    expect(outcome.ok).toBe(true)
    expect(Object.values(outcome.results!).every((value) => value === 0)).toBe(true)
    expect(outcome.warnings.some((warning) => warning.code === 'NO_APPLIANCES')).toBe(true)
  })

  it('keeps an empty scenario at zero with a tiny solar-hours input', () => {
    const scenario = {...baseScenario(), appliances: [], solarHours: 5e-324, solarSystemLosses: 0.5}
    const outcome = plan(scenario, DEMO_CATALOG)
    expect(outcome.ok).toBe(true)
    expect(Object.values(outcome.results!).every((value) => value === 0)).toBe(true)
  })

  it('keeps delivered AC energy at or above demand across loss and demand boundaries', () => {
    for (const dailyWh of [1, 50, 410, 1000, 5000]) {
      let previousRequiredSolarWatts = 0
      for (const solarSystemLosses of [0, 0.1, 0.2, 0.3, 0.5, 0.75, 0.9]) {
        const scenario = {
          ...baseScenario(),
          appliances: [{name: 'Load', watts: dailyWh, hours: 1, dutyCycle: 1}],
          solarSystemLosses,
        }
        const outcome = plan(scenario, DEMO_CATALOG)
        expect(outcome.ok).toBe(true)
        const r = outcome.results!
        const tolerance = 1e-9 * Math.max(1, dailyWh)
        expect(r.dailyDeliveredAcWh + tolerance).toBeGreaterThanOrEqual(r.totalDailyWh)
        expect(r.bankUsableAcWh + tolerance).toBeGreaterThanOrEqual(r.totalDailyWh * scenario.autonomyDays)
        expect(r.requiredSolarWatts).toBeGreaterThanOrEqual(previousRequiredSolarWatts)
        previousRequiredSolarWatts = r.requiredSolarWatts
      }
    }
  })

  it('is deterministic: identical input gives identical output', () => {
    const first = planSystem(baseScenario(), DEMO_CATALOG)
    const second = planSystem(baseScenario(), DEMO_CATALOG)
    expect(first).toEqual(second)
  })

  it('plan() validates unknown input before calculating', () => {
    const outcome = plan({...baseScenario(), solarHours: 0}, DEMO_CATALOG)
    expect(outcome.ok).toBe(false)
    expect(outcome.results).toBeNull()
    expect(outcome.errors.length).toBeGreaterThan(0)
  })
})
