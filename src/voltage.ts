export function compatibleSeriesCount(systemVoltage: number, batteryVoltage: number): number | null {
  if (
    !Number.isFinite(systemVoltage) ||
    !Number.isFinite(batteryVoltage) ||
    systemVoltage <= 0 ||
    batteryVoltage <= 0
  ) {
    return null
  }

  const ratio = systemVoltage / batteryVoltage
  const count = Math.round(ratio)
  if (!Number.isSafeInteger(count) || count < 1 || Math.abs(ratio - count) > 1e-12) return null

  const nominalVoltage = count * batteryVoltage
  if (!Number.isFinite(nominalVoltage)) return null
  const floatingTolerance = Number.EPSILON * 8 * Math.max(1, Math.abs(systemVoltage), Math.abs(nominalVoltage))
  const tolerance = Math.min(1e-9, floatingTolerance)

  return Math.abs(systemVoltage - nominalVoltage) <= tolerance ? count : null
}
