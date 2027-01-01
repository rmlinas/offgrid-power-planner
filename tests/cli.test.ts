import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {main} from '../src/cli.js'

let logs: string[]
let errors: string[]
let logSpy: ReturnType<typeof vi.spyOn>
let errorSpy: ReturnType<typeof vi.spyOn>
let tempDir: string

beforeEach(() => {
  logs = []
  errors = []
  logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logs.push(args.join(' '))
  })
  errorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    errors.push(args.join(' '))
  })
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'offgrid-cli-'))
})

afterEach(() => {
  logSpy.mockRestore()
  errorSpy.mockRestore()
  fs.rmSync(tempDir, {recursive: true, force: true})
})

function writeScenario(name: string, content: string): string {
  const file = path.join(tempDir, name)
  fs.writeFileSync(file, content, 'utf8')
  return file
}

const validJson = JSON.stringify({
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

describe('offgrid-plan CLI', () => {
  it('lists presets', () => {
    const code = main(['--list-presets'])
    expect(code).toBe(0)
    expect(logs.join('\n')).toContain('Tiny Cabin')
  })

  it('prints JSON results for a preset', () => {
    const code = main(['--preset', 'Tiny Cabin'])
    expect(code).toBe(0)
    const output = JSON.parse(logs.join('\n'))
    expect(typeof output.results.totalDailyWh).toBe('number')
    expect(typeof output.results.dailyDcWh).toBe('number')
    expect(typeof output.results.dailyDeliveredAcWh).toBe('number')
    expect(typeof output.results.bankUsableAcWh).toBe('number')
    expect(output.results.numSolarPanels).toBeGreaterThanOrEqual(1)
    expect(Array.isArray(output.warnings)).toBe(true)
  })

  it('fails nonzero for an unknown preset', () => {
    const code = main(['--preset', 'No Such Preset'])
    expect(code).toBe(1)
    expect(errors.join('\n')).toContain('unknown preset')
  })

  it('accepts a valid scenario JSON file', () => {
    const file = writeScenario('valid.json', validJson)
    const code = main(['--input', file])
    expect(code).toBe(0)
    const output = JSON.parse(logs.join('\n'))
    expect(output.results.totalDailyWh).toBeCloseTo(50, 5)
  })

  it('fails nonzero for invalid JSON', () => {
    const file = writeScenario('broken.json', '{not json')
    expect(main(['--input', file])).toBe(1)
  })

  it('fails nonzero for a missing file', () => {
    expect(main(['--input', path.join(tempDir, 'missing.json')])).toBe(1)
  })

  it('fails nonzero for an invalid scenario', () => {
    const file = writeScenario('invalid.json', JSON.stringify({appliances: []}))
    const code = main(['--input', file])
    expect(code).toBe(1)
    expect(errors.length).toBeGreaterThan(0)
  })

  it('returns usage error when no mode is given', () => {
    expect(main([])).toBe(2)
  })

  it('returns usage error when both modes are given', () => {
    const file = writeScenario('valid.json', validJson)
    expect(main(['--preset', 'Tiny Cabin', '--input', file])).toBe(2)
  })

  it('prints help with exit 0', () => {
    expect(main(['--help'])).toBe(0)
    expect(logs.join('\n')).toContain('Usage: offgrid-plan')
  })

  it('fails nonzero instead of printing nulls for non-finite results', () => {
    const scenario = JSON.parse(validJson)
    scenario.appliances = [{name: 'X', watts: 1e308, hours: 24, dutyCycle: 1}]
    const file = writeScenario('extreme.json', JSON.stringify(scenario))
    expect(main(['--input', file])).toBe(1)
    expect(logs).toHaveLength(0)
    expect(errors.join('\n')).toContain('NON_FINITE_RESULT')
  })
})
