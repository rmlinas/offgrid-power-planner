export interface Appliance {
  name: string
  watts: number
  hours: number
  dutyCycle: number
  surgeWatts?: number
  powerFactor?: number
}

export interface SolarPanel {
  id: string
  model: string
  power_watts: number
}

export interface Battery {
  id: string
  model: string
  capacity_ah: number
  voltage_v: number
  type: string
  max_dod: number
  efficiency_roundtrip: number
}

export interface PlanCatalog {
  solarPanels: SolarPanel[]
  batteries: Battery[]
}

export interface SystemInput {
  appliances: Appliance[]
  autonomyDays: number
  solarHours: number
  systemVoltage: number
  inverterEfficiency: number
  solarSystemLosses: number
  tempFactor: number
  panelId: string
  batteryId: string
}

export interface SystemResults {
  totalDailyWh: number
  averageLoadWatts: number
  dailyDcWh: number
  dailyAh: number
  requiredSolarWatts: number
  requiredBatteryAh: number
  requiredBatteryKWh: number
  numSeriesBatteries: number
  numParallelBatteries: number
  numBatteries: number
  numSolarPanels: number
  continuousLoadWatts: number
  maxSurgeWatts: number
  requiredInverterWatts: number
  requiredInverterInputWatts: number
  requiredInverterVa: number
  requiredChargeControllerAmps: number
  dailyProductionWh: number
  dailyDeliveredAcWh: number
  bankUsableAcWh: number
}

export interface PlanIssue {
  code: string
  message: string
}

export interface PlanOutcome {
  ok: boolean
  results: SystemResults | null
  errors: PlanIssue[]
  warnings: PlanIssue[]
}

export interface ValidationResult {
  scenario: SystemInput | null
  errors: PlanIssue[]
  warnings: PlanIssue[]
}
