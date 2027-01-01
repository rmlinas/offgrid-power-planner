import type {SystemInput} from './types.js'

const DEFAULT_EFFICIENCIES = {inverterEfficiency: 0.9, solarSystemLosses: 0.2}

/** Fictional demo scenarios; appliance names and values are invented. */
export const PRESETS: Record<string, SystemInput> = {
  'Tiny Cabin': {
    appliances: [
      {name: 'LED Lights', watts: 15, hours: 8, dutyCycle: 1},
      {name: 'Laptop', watts: 60, hours: 4, dutyCycle: 1},
      {name: 'Phone Charging', watts: 10, hours: 6, dutyCycle: 1},
      {name: 'Water Pump (small)', watts: 100, hours: 0.5, dutyCycle: 1, surgeWatts: 300},
      {name: 'Comms Radio', watts: 5, hours: 24, dutyCycle: 1},
    ],
    autonomyDays: 3,
    solarHours: 4,
    systemVoltage: 12,
    tempFactor: 1.1,
    panelId: 'demo-panel-100',
    batteryId: 'demo-batt-agm-100-12',
    ...DEFAULT_EFFICIENCIES,
  },
  'Remote Workshop': {
    appliances: [
      {name: 'LED Lights (Shop)', watts: 50, hours: 6, dutyCycle: 1},
      {name: 'Power Drill (intermittent)', watts: 700, hours: 0.2, dutyCycle: 1, surgeWatts: 1500},
      {name: 'Soldering Iron', watts: 40, hours: 3, dutyCycle: 1},
      {name: 'Small Air Compressor (intermittent)', watts: 1000, hours: 0.1, dutyCycle: 1, surgeWatts: 3000},
      {name: 'Laptop', watts: 60, hours: 8, dutyCycle: 1},
    ],
    autonomyDays: 2,
    solarHours: 6,
    systemVoltage: 24,
    tempFactor: 1,
    panelId: 'demo-panel-300',
    batteryId: 'demo-batt-lifepo4-100-12',
    ...DEFAULT_EFFICIENCIES,
  },
  'Family Home (Moderate)': {
    appliances: [
      {name: 'LED Lights (Home)', watts: 100, hours: 8, dutyCycle: 1},
      {name: 'Refrigerator', watts: 100, hours: 24, dutyCycle: 0.33, surgeWatts: 500},
      {name: 'Freezer', watts: 150, hours: 24, dutyCycle: 0.25, surgeWatts: 700},
      {name: 'Microwave (intermittent)', watts: 1000, hours: 0.05, dutyCycle: 1, surgeWatts: 1800},
      {name: 'Washing Machine (intermittent)', watts: 500, hours: 0.5, dutyCycle: 1, surgeWatts: 1500},
      {name: 'Laptop/Tablet Charging', watts: 150, hours: 6, dutyCycle: 1},
      {name: 'Water Pump (house)', watts: 500, hours: 1, dutyCycle: 1, surgeWatts: 1500},
    ],
    autonomyDays: 2,
    solarHours: 5,
    systemVoltage: 48,
    tempFactor: 1,
    panelId: 'demo-panel-450',
    batteryId: 'demo-batt-lifepo4-200-12',
    ...DEFAULT_EFFICIENCIES,
  },
}
