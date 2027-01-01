import {describe, expect, it} from 'vitest'
import {DEMO_CATALOG} from '../src/catalog.js'
import {plan} from '../src/index.js'
import {PRESETS} from '../src/presets.js'

describe('fictional demo presets', () => {
  it('every preset resolves its components in the demo catalog', () => {
    for (const [name, preset] of Object.entries(PRESETS)) {
      expect(DEMO_CATALOG.solarPanels.some((panel) => panel.id === preset.panelId), name).toBe(true)
      expect(DEMO_CATALOG.batteries.some((battery) => battery.id === preset.batteryId), name).toBe(true)
    }
  })

  it('every preset computes finite positive planning results', () => {
    for (const [name, preset] of Object.entries(PRESETS)) {
      const outcome = plan(preset, DEMO_CATALOG)
      expect(outcome.ok, name).toBe(true)
      const results = outcome.results!
      expect(results.totalDailyWh, name).toBeGreaterThan(0)
      expect(results.numSolarPanels, name).toBeGreaterThanOrEqual(1)
      expect(results.numBatteries, name).toBeGreaterThanOrEqual(1)
      for (const value of Object.values(results)) {
        expect(Number.isFinite(value), name).toBe(true)
      }
      const battery = DEMO_CATALOG.batteries.find((entry) => entry.id === preset.batteryId)!
      expect(results.numSeriesBatteries * battery.voltage_v, name).toBe(preset.systemVoltage)
      const tolerance = 1e-9 * Math.max(1, results.totalDailyWh)
      expect(results.dailyDcWh * preset.inverterEfficiency, name).toBeCloseTo(results.totalDailyWh, 8)
      expect(results.dailyDeliveredAcWh + tolerance, name).toBeGreaterThanOrEqual(results.totalDailyWh)
      const autonomyTolerance = 1e-9 * Math.max(1, results.totalDailyWh * preset.autonomyDays)
      expect(
        results.bankUsableAcWh + autonomyTolerance,
        name,
      ).toBeGreaterThanOrEqual(results.totalDailyWh * preset.autonomyDays)
    }
  })

  it('presets are deterministic', () => {
    for (const preset of Object.values(PRESETS)) {
      expect(plan(preset, DEMO_CATALOG)).toEqual(plan(preset, DEMO_CATALOG))
    }
  })

  it('demo catalog contains only fictional entries', () => {
    for (const entry of [...DEMO_CATALOG.solarPanels, ...DEMO_CATALOG.batteries]) {
      expect(entry.id.startsWith('demo-')).toBe(true)
      expect(entry.model.startsWith('Demo')).toBe(true)
    }
  })
})
