import type {PlanCatalog, PlanIssue, SystemInput, ValidationResult} from './types.js'
import {compatibleSeriesCount} from './voltage.js'

const MAX_APPLIANCES = 1000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function issue(code: string, message: string): PlanIssue {
  return {code, message}
}

export function validateScenario(input: unknown, catalog: PlanCatalog): ValidationResult {
  const errors: PlanIssue[] = []
  const warnings: PlanIssue[] = []
  if (!isRecord(input)) {
    return {scenario: null, errors: [issue('INVALID_INPUT', 'Scenario must be an object.')], warnings}
  }

  const appliances: SystemInput['appliances'] = []
  if (!Array.isArray(input.appliances)) {
    errors.push(issue('INVALID_APPLIANCES', 'appliances must be an array.'))
  } else if (input.appliances.length > MAX_APPLIANCES) {
    errors.push(issue('TOO_MANY_APPLIANCES', `appliances must contain at most ${MAX_APPLIANCES} entries.`))
  } else {
    input.appliances.forEach((raw, index) => {
      const label = `appliances[${index}]`
      if (!isRecord(raw)) {
        errors.push(issue('INVALID_APPLIANCE', `${label} must be an object.`))
        return
      }
      if (typeof raw.name !== 'string' || raw.name.trim() === '') {
        errors.push(issue('INVALID_APPLIANCE_NAME', `${label}.name must be a non-empty string.`))
      }
      if (!isFiniteNumber(raw.watts) || raw.watts < 0) {
        errors.push(issue('INVALID_WATTS', `${label}.watts must be a finite number >= 0.`))
      }
      if (!isFiniteNumber(raw.hours) || raw.hours < 0 || raw.hours > 24) {
        errors.push(issue('INVALID_HOURS', `${label}.hours must be between 0 and 24.`))
      }
      if (!isFiniteNumber(raw.dutyCycle) || raw.dutyCycle < 0 || raw.dutyCycle > 1) {
        errors.push(issue('INVALID_DUTY_CYCLE', `${label}.dutyCycle must be between 0 and 1.`))
      }
      if (raw.surgeWatts !== undefined && (!isFiniteNumber(raw.surgeWatts) || raw.surgeWatts < 0)) {
        errors.push(issue('INVALID_SURGE_WATTS', `${label}.surgeWatts must be >= 0 when provided.`))
      }
      if (
        raw.powerFactor !== undefined &&
        (!isFiniteNumber(raw.powerFactor) || raw.powerFactor <= 0 || raw.powerFactor > 1)
      ) {
        errors.push(issue('INVALID_POWER_FACTOR', `${label}.powerFactor must be in (0, 1] when provided.`))
      }
      appliances.push({
        name: typeof raw.name === 'string' ? raw.name : '',
        watts: isFiniteNumber(raw.watts) ? raw.watts : 0,
        hours: isFiniteNumber(raw.hours) ? raw.hours : 0,
        dutyCycle: isFiniteNumber(raw.dutyCycle) ? raw.dutyCycle : 0,
        surgeWatts:
          raw.surgeWatts === undefined ? undefined : isFiniteNumber(raw.surgeWatts) ? raw.surgeWatts : 0,
        powerFactor:
          raw.powerFactor === undefined ? undefined : isFiniteNumber(raw.powerFactor) ? raw.powerFactor : 0,
      })
    })
  }

  const readNumber = (key: string, validate: (value: number) => string | null): number => {
    const value = input[key]
    if (!isFiniteNumber(value)) {
      errors.push(issue(`INVALID_${key}`, `${key} must be a finite number.`))
      return 0
    }
    const problem = validate(value)
    if (problem !== null) errors.push(issue(`INVALID_${key}`, `${key}: ${problem}`))
    return value
  }

  const autonomyDays = readNumber('autonomyDays', (value) => (value <= 0 ? 'must be > 0.' : null))
  const solarHours = readNumber('solarHours', (value) =>
    value <= 0 || value > 24 ? 'must be > 0 and <= 24.' : null,
  )
  const systemVoltage = readNumber('systemVoltage', (value) => (value <= 0 ? 'must be > 0.' : null))
  const inverterEfficiency = readNumber('inverterEfficiency', (value) =>
    value <= 0 || value > 1 ? 'must be in (0, 1].' : null,
  )
  const solarSystemLosses = readNumber('solarSystemLosses', (value) =>
    value < 0 || value >= 1 ? 'must be in [0, 1).' : null,
  )
  const tempFactor = readNumber('tempFactor', (value) => (value <= 0 ? 'must be > 0.' : null))
  if (isFiniteNumber(input.solarHours) && input.solarHours > 12) {
    warnings.push(issue('HIGH_SOLAR_HOURS', `solarHours ${input.solarHours} is unusually high for peak sun hours per day.`))
  }

  const panelId = input.panelId
  const batteryId = input.batteryId
  const panel = catalog.solarPanels.find((entry) => entry.id === panelId)
  const battery = catalog.batteries.find((entry) => entry.id === batteryId)
  if (typeof panelId !== 'string' || !panel) {
    errors.push(issue('UNKNOWN_PANEL', `panelId ${JSON.stringify(panelId)} does not match any catalog solar panel.`))
  }
  if (typeof batteryId !== 'string' || !battery) {
    errors.push(issue('UNKNOWN_BATTERY', `batteryId ${JSON.stringify(batteryId)} does not match any catalog battery.`))
  }
  if (panel && (!isFiniteNumber(panel.power_watts) || panel.power_watts <= 0)) {
    errors.push(issue('INVALID_CATALOG_PANEL', `Panel ${panel.id}: power_watts must be > 0.`))
  }
  if (battery) {
    if (!isFiniteNumber(battery.capacity_ah) || battery.capacity_ah <= 0) {
      errors.push(issue('INVALID_CATALOG_BATTERY', `Battery ${battery.id}: capacity_ah must be > 0.`))
    }
    if (!isFiniteNumber(battery.voltage_v) || battery.voltage_v <= 0) {
      errors.push(issue('INVALID_CATALOG_BATTERY', `Battery ${battery.id}: voltage_v must be > 0.`))
    }
    if (!isFiniteNumber(battery.max_dod) || battery.max_dod <= 0 || battery.max_dod > 1) {
      errors.push(issue('INVALID_CATALOG_BATTERY', `Battery ${battery.id}: max_dod must be in (0, 1].`))
    }
    if (
      !isFiniteNumber(battery.efficiency_roundtrip) ||
      battery.efficiency_roundtrip <= 0 ||
      battery.efficiency_roundtrip > 1
    ) {
      errors.push(issue('INVALID_CATALOG_BATTERY', `Battery ${battery.id}: efficiency_roundtrip must be in (0, 1].`))
    }
    if (isFiniteNumber(systemVoltage) && isFiniteNumber(battery.voltage_v) && battery.voltage_v > 0) {
      if (systemVoltage < battery.voltage_v) {
        errors.push(
          issue('VOLTAGE_BELOW_BATTERY', `systemVoltage ${systemVoltage}V is below the selected battery voltage ${battery.voltage_v}V.`),
        )
      } else if (compatibleSeriesCount(systemVoltage, battery.voltage_v) === null) {
        errors.push(
          issue(
            'VOLTAGE_NOT_MULTIPLE',
            `systemVoltage ${systemVoltage}V must be an integer multiple of battery voltage ${battery.voltage_v}V; rounded-up series batteries are not compatible.`,
          ),
        )
      }
    }
  }

  if (errors.length > 0) return {scenario: null, errors, warnings}
  return {
    scenario: {
      appliances,
      autonomyDays,
      solarHours,
      systemVoltage,
      inverterEfficiency,
      solarSystemLosses,
      tempFactor,
      panelId: panelId as string,
      batteryId: batteryId as string,
    },
    errors: [],
    warnings,
  }
}
