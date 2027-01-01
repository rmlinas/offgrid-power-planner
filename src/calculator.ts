import type {PlanCatalog, PlanOutcome, SystemInput, SystemResults} from './types.js'
import {compatibleSeriesCount} from './voltage.js'

function errorOutcome(
  code: string,
  message: string,
  warnings: PlanOutcome['warnings'],
): PlanOutcome {
  return {ok: false, results: null, errors: [{code, message}], warnings}
}

export function planSystem(scenario: SystemInput, catalog: PlanCatalog): PlanOutcome {
  const panel = catalog.solarPanels.find((entry) => entry.id === scenario.panelId)
  const battery = catalog.batteries.find((entry) => entry.id === scenario.batteryId)
  if (!panel || !battery) {
    return errorOutcome('UNKNOWN_COMPONENT', 'Selected panel or battery not found in catalog.', [])
  }

  const warnings: PlanOutcome['warnings'] = []
  const seriesCount = compatibleSeriesCount(scenario.systemVoltage, battery.voltage_v)
  if (seriesCount === null) {
    const belowBattery = scenario.systemVoltage < battery.voltage_v
    return errorOutcome(
      belowBattery ? 'VOLTAGE_BELOW_BATTERY' : 'VOLTAGE_NOT_MULTIPLE',
      belowBattery
        ? `systemVoltage ${scenario.systemVoltage}V is below the selected battery voltage ${battery.voltage_v}V.`
        : `systemVoltage ${scenario.systemVoltage}V must be an integer multiple of battery voltage ${battery.voltage_v}V.`,
      warnings,
    )
  }

  const activeAppliances = scenario.appliances.filter(
    (app) => app.hours > 0 && app.dutyCycle > 0 && (app.watts > 0 || (app.surgeWatts ?? 0) > 0),
  )
  if (scenario.appliances.length === 0) {
    warnings.push({code: 'NO_APPLIANCES', message: 'No appliances: all results are zero.'})
  }
  if (activeAppliances.some((app) => app.powerFactor === undefined)) {
    warnings.push({
      code: 'POWER_FACTOR_ASSUMED',
      message: 'Appliances without powerFactor use unity power factor; check the VA rating for reactive loads.',
    })
  }
  if (activeAppliances.some((app) => app.surgeWatts === undefined)) {
    warnings.push({
      code: 'SURGE_NOT_SPECIFIED',
      message: 'Appliances without surgeWatts have no surge above normal running power; verify startup current.',
    })
  }

  const totalDailyWh = scenario.appliances.reduce((sum, app) => sum + app.watts * app.hours * app.dutyCycle, 0)
  const averageLoadWatts = totalDailyWh / 24
  const hasEnergyDemand = totalDailyWh > 0
  const dailyDcWh = hasEnergyDemand ? totalDailyWh / scenario.inverterEfficiency : 0
  const dailyAh = hasEnergyDemand ? dailyDcWh / scenario.systemVoltage : 0
  const netSolarFactor = 1 - scenario.solarSystemLosses
  const requiredSolarWatts = hasEnergyDemand
    ? dailyDcWh / (battery.efficiency_roundtrip * scenario.solarHours * netSolarFactor)
    : 0
  const requiredBatteryAh = hasEnergyDemand
    ? (dailyAh * scenario.autonomyDays * scenario.tempFactor) / battery.max_dod
    : 0
  const requiredBatteryKWh = (requiredBatteryAh * scenario.systemVoltage) / 1000
  const numSeriesBatteries = hasEnergyDemand ? seriesCount : 0
  const numParallelBatteries = hasEnergyDemand
    ? Math.max(1, Math.ceil(requiredBatteryAh / battery.capacity_ah))
    : 0
  const numBatteries = numParallelBatteries * numSeriesBatteries
  const numSolarPanels = hasEnergyDemand
    ? Math.max(1, Math.ceil(requiredSolarWatts / panel.power_watts))
    : 0

  const continuousLoadWatts = activeAppliances.reduce((sum, app) => sum + app.watts, 0)
  const maxSurgeWatts = activeAppliances.reduce(
    (sum, app) => sum + Math.max(app.watts, app.surgeWatts ?? app.watts),
    0,
  )
  const requiredInverterWatts = Math.max(continuousLoadWatts, maxSurgeWatts)
  const requiredInverterInputWatts = requiredInverterWatts / scenario.inverterEfficiency
  const requiredInverterVa = activeAppliances.reduce((sum, app) => {
    const surgeWatts = Math.max(app.watts, app.surgeWatts ?? app.watts)
    return sum + surgeWatts / (app.powerFactor ?? 1)
  }, 0)
  const requiredChargeControllerAmps = ((numSolarPanels * panel.power_watts) / scenario.systemVoltage) * 1.25
  const dailyProductionWh =
    numSolarPanels * panel.power_watts * scenario.solarHours * netSolarFactor
  const bankUsableAcWh =
    numBatteries * battery.capacity_ah * battery.voltage_v * battery.max_dod * scenario.inverterEfficiency
  const solarDeliveredAcWh = dailyProductionWh * battery.efficiency_roundtrip * scenario.inverterEfficiency
  const dailyDeliveredAcWh = hasEnergyDemand ? Math.min(solarDeliveredAcWh, bankUsableAcWh) : 0
  const autonomyDemandWh = totalDailyWh * scenario.autonomyDays

  const results: SystemResults = {
    totalDailyWh,
    averageLoadWatts,
    dailyDcWh,
    dailyAh,
    requiredSolarWatts,
    requiredBatteryAh,
    requiredBatteryKWh,
    numSeriesBatteries,
    numParallelBatteries,
    numBatteries,
    numSolarPanels,
    continuousLoadWatts,
    maxSurgeWatts,
    requiredInverterWatts,
    requiredInverterInputWatts,
    requiredInverterVa,
    requiredChargeControllerAmps,
    dailyProductionWh,
    dailyDeliveredAcWh,
    bankUsableAcWh,
  }

  if (Object.values(results).some((value) => !Number.isFinite(value))) {
    return errorOutcome(
      'NON_FINITE_RESULT',
      'Calculation produced a non-finite result; the scenario is outside the supported numeric domain.',
      warnings,
    )
  }
  if (!Number.isFinite(solarDeliveredAcWh) || !Number.isFinite(autonomyDemandWh)) {
    return errorOutcome(
      'NON_FINITE_RESULT',
      'Calculation produced a non-finite energy-balance intermediate; the scenario is outside the supported numeric domain.',
      warnings,
    )
  }
  if (Object.values(results).some((value) => value < 0) || autonomyDemandWh < 0) {
    return errorOutcome('INVALID_RESULT', 'Calculation produced a negative result.', warnings)
  }

  const countKeys = [
    'numSeriesBatteries',
    'numParallelBatteries',
    'numBatteries',
    'numSolarPanels',
  ] as const
  if (countKeys.some((key) => !Number.isSafeInteger(results[key]))) {
    return errorOutcome('UNSAFE_COUNT', 'Calculation produced an unsafe component count.', warnings)
  }

  const energyTolerance = 1e-9 * Math.max(1, Math.abs(totalDailyWh))
  if (hasEnergyDemand && solarDeliveredAcWh + energyTolerance < totalDailyWh) {
    return errorOutcome(
      'SOLAR_ENERGY_BALANCE',
      'Calculated solar energy delivered through the battery and inverter is below AC demand.',
      warnings,
    )
  }

  const autonomyTolerance = 1e-9 * Math.max(1, Math.abs(autonomyDemandWh))
  if (hasEnergyDemand && bankUsableAcWh + autonomyTolerance < autonomyDemandWh) {
    return errorOutcome(
      'BATTERY_CAPACITY_INSUFFICIENT',
      'Selected battery bank usable AC energy is below demand multiplied by autonomy days.',
      warnings,
    )
  }

  if (hasEnergyDemand && dailyDeliveredAcWh + energyTolerance < totalDailyWh) {
    return errorOutcome(
      'AC_ENERGY_BALANCE',
      'Calculated delivered AC energy is below daily AC demand.',
      warnings,
    )
  }

  return {ok: true, results, errors: [], warnings}
}
