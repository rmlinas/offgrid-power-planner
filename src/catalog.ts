import type {PlanCatalog} from './types.js'

// Fictional demonstration catalog: every entry is invented for planning
// demos. These are not real products, prices or offers.
export const DEMO_CATALOG: PlanCatalog = {
  solarPanels: [
    {id: 'demo-panel-100', model: 'DemoPanel 100W', power_watts: 100},
    {id: 'demo-panel-300', model: 'DemoPanel 300W', power_watts: 300},
    {id: 'demo-panel-450', model: 'DemoPanel 450W', power_watts: 450},
  ],
  batteries: [
    {
      id: 'demo-batt-lifepo4-100-12',
      model: 'DemoLiFePO4 100Ah 12V',
      capacity_ah: 100,
      voltage_v: 12,
      type: 'LiFePO4',
      max_dod: 0.85,
      efficiency_roundtrip: 0.98,
    },
    {
      id: 'demo-batt-lifepo4-200-12',
      model: 'DemoLiFePO4 200Ah 12V',
      capacity_ah: 200,
      voltage_v: 12,
      type: 'LiFePO4',
      max_dod: 0.85,
      efficiency_roundtrip: 0.98,
    },
    {
      id: 'demo-batt-agm-100-12',
      model: 'DemoAGM 100Ah 12V',
      capacity_ah: 100,
      voltage_v: 12,
      type: 'Lead-Acid (AGM)',
      max_dod: 0.5,
      efficiency_roundtrip: 0.85,
    },
    {
      id: 'demo-batt-lifepo4-100-48',
      model: 'DemoLiFePO4 100Ah 48V',
      capacity_ah: 100,
      voltage_v: 48,
      type: 'LiFePO4',
      max_dod: 0.9,
      efficiency_roundtrip: 0.98,
    },
  ],
}
