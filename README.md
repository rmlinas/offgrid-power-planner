# offgrid-power-planner

Deterministic off-grid solar power planning calculator: a pure TypeScript
calculation module plus a small CLI. Zero runtime dependencies.

> **Disclaimer:** results are rough **planning estimates only**. This tool does
> not produce a certified electrical system design and does not replace a
> qualified electrician or engineering review. The built-in component catalog
> and presets are **fictional demonstration data** — they do not describe real
> products, prices or offers.

**License: [MIT](LICENSE).**

**Release:** v0.1.0, an independently reviewed planning-estimate library and CLI.

## Screenshot

![Off-grid Power Planner JSON estimate for the Tiny Cabin preset](docs/screenshots/offgrid-power-planner.png)

Captured from the Tiny Cabin preset.

## Features

- Pure, deterministic calculation module (no I/O, no randomness, no UI).
- Runtime validation of every scenario with collected, coded errors.
- CLI for presets and JSON scenarios; JSON results on stdout.
- Fictional demo catalog and presets, clearly marked as invented data.
- Explicit AC, DC, solar-side and delivered-energy boundaries with conservation
  postconditions.
- Finite-result and safe-component-count postconditions; invalid calculations
  never return a successful JSON result.

## Formulas and units

Given appliances with `watts` (AC real power, W), `hours` (h/day),
`dutyCycle` (0–1), optional total startup `surgeWatts` (W), and optional
`powerFactor` (0–1]:

| Result | Formula | Unit / meaning |
|---|---|---|
| `totalDailyWh` | Σ watts · hours · dutyCycle | Wh/day of **AC demand** |
| `averageLoadWatts` | totalDailyWh / 24 | W, daily average AC load |
| `dailyDcWh` | totalDailyWh / inverterEfficiency | Wh/day of DC energy drawn from the battery |
| `dailyAh` | dailyDcWh / **systemVoltage** | Ah/day of DC battery discharge |
| `requiredSolarWatts` | dailyDcWh / (efficiency_roundtrip · solarHours · (1 − solarSystemLosses)) | W of panel nameplate |
| `requiredBatteryAh` | dailyAh · autonomyDays · tempFactor / max_dod | Ah of required battery nameplate capacity |
| `requiredBatteryKWh` | requiredBatteryAh · **systemVoltage** / 1000 | kWh of required battery nameplate capacity |
| `numSeriesBatteries` | systemVoltage / battery.voltage_v when energy demand is nonzero; otherwise 0 | count; exact compatible ratio required |
| `numParallelBatteries` | max(1, ceil(requiredBatteryAh / capacity_ah)) when energy demand is nonzero; otherwise 0 | count |
| `numBatteries` | numSeriesBatteries · numParallelBatteries | count |
| `numSolarPanels` | max(1, ceil(requiredSolarWatts / panel.power_watts)) when energy demand is nonzero; otherwise 0 | count |
| `continuousLoadWatts` | Σ watts over active appliances | W, conservative concurrent normal AC load |
| `maxSurgeWatts` | Σ max(watts, surgeWatts ?? watts) over active appliances | W, conservative coincident startup/operating AC load |
| `requiredInverterWatts` | max(continuousLoadWatts, maxSurgeWatts) | W, AC output real-power rating |
| `requiredInverterInputWatts` | requiredInverterWatts / inverterEfficiency | W, DC input power |
| `requiredInverterVa` | Σ max(watts, surgeWatts ?? watts) / (powerFactor ?? 1) over active appliances | VA, AC output apparent-power rating |
| `requiredChargeControllerAmps` | numSolarPanels · panel.power_watts / systemVoltage · **1.25** | A, estimate only |
| `dailyProductionWh` | numSolarPanels · panel.power_watts · solarHours · (1 − solarSystemLosses) | Wh/day of **solar-side DC yield**, after solar losses and before battery recharge loss |
| `bankUsableAcWh` | numBatteries · capacity_ah · voltage_v · max_dod · inverterEfficiency | Wh of modeled usable AC energy from the selected bank for one discharge |
| `dailyDeliveredAcWh` | min(dailyProductionWh · efficiency_roundtrip · inverterEfficiency, bankUsableAcWh) | Wh/day of delivered AC energy after the modeled battery/inverter path and bank limit |

An appliance is active for load sizing when `hours > 0`, `dutyCycle > 0`, and
it has nonzero operating or surge power. `dutyCycle` affects energy use; it
does **not** reduce the capacity needed while an appliance is running.

### Energy boundaries and loss assumptions

The energy flow is deliberately explicit:

1. `totalDailyWh` is AC energy demanded at the inverter output.
2. `dailyDcWh = totalDailyWh / inverterEfficiency` is DC energy drawn from the
   battery. The same inverter efficiency is used for peak
   `requiredInverterInputWatts`; it is not an AC nameplate derating.
3. `dailyProductionWh` is solar-side DC energy after `solarSystemLosses`.
   `solarSystemLosses` is only an array/DC collection loss, not an
   all-inclusive AC-side loss.
4. `efficiency_roundtrip` is a **planning recharge factor**, not a measured
   discharge efficiency. Solar must supply `dailyDcWh / efficiency_roundtrip`
   before solar losses. It is applied once at that recharge boundary and is not
   also applied to battery nameplate capacity or `bankUsableAcWh`.
5. `max_dod` is treated as the usable discharge fraction for this planning
   model. `bankUsableAcWh` therefore includes `max_dod` and inverter efficiency,
   but no additional round-trip discharge derating.
6. `dailyDeliveredAcWh` is the smaller of solar energy delivered through the
   modeled battery/inverter path and the selected bank's usable AC energy.

A successful nonzero plan must satisfy all of these independent checks within
numerical tolerance:

- solar energy delivered through the battery and inverter covers `totalDailyWh`;
- `bankUsableAcWh` covers `totalDailyWh · autonomyDays`;
- `dailyDeliveredAcWh` covers `totalDailyWh`.

Otherwise the calculator returns `SOLAR_ENERGY_BALANCE`,
`BATTERY_CAPACITY_INSUFFICIENT`, or `AC_ENERGY_BALANCE` and no results. The
final autonomy check also prevents a small `tempFactor` or rounding from
silently approving an undersized bank.

### Load sizing and equipment assumptions

- Inverter sizing uses a conservative bound: all active appliances may run
  concurrently, and their startup draws may coincide. It is not a diversity or
  simultaneity schedule.
- `surgeWatts` is the **total** startup draw of that appliance, not an
  increment to add to other appliances' normal load. If it is omitted, no
  surge above normal running power is modeled and a `SURGE_NOT_SPECIFIED`
  warning is returned; verify motor and compressor startup current.
- `requiredInverterWatts` is the AC output real-power rating. Inverter
  efficiency is applied to daily DC energy and `requiredInverterInputWatts`,
  not to the AC nameplate rating.
- `powerFactor` is optional and defaults to 1 with a `POWER_FACTOR_ASSUMED`
  warning. Check `requiredInverterVa` as well as `requiredInverterWatts` for
  reactive loads; unknown power factor is not silently treated as a certified
  electrical design.
- Amp-hours and battery energy are referred to the **system voltage**. The
  selected battery voltage must divide the system voltage into an integer
  series count (within floating-point tolerance). A non-integer ratio is an
  error, not a warning or a rounded-up recommendation.
- The charge-controller value estimates output current only. It does not check
  PV Voc, Isc, temperature behavior, controller input ratings, or electrical
  compatibility. Battery estimates likewise do not verify BMS power limits,
  series/parallel allowances, recovery time, or temperature behavior.
- An empty appliance list returns zero for every result field and a
  `NO_APPLIANCES` warning.

## Corrections versus the original script

The calculation logic was extracted from a React component and reviewed.
Deliberate corrections and hardening:

- **System voltage fix:** the original computed `dailyAh` and battery energy
  using the selected *battery* voltage. When `systemVoltage` was a multiple of
  the battery voltage (e.g. a 48 V system with 12 V batteries) this
  overestimated the battery bank. Both now use `systemVoltage`; battery energy
  in kWh is invariant under compatible voltage changes.
- **Compatible battery banks:** a system voltage below the battery voltage or
  not an integer multiple of it is rejected. The calculator never silently
  rounds an incompatible bank up to a different nominal voltage.
- **AC/DC energy balance:** inverter efficiency is included in daily DC demand,
  battery capacity, solar sizing and delivered AC energy. Solar collection
  losses and battery recharge loss are separate and are not double-counted.
- **Solar energy balance:** required array power is derived from the same net
  energy model as daily production and delivered AC energy, avoiding the
  previous inconsistent `1 + loss` versus `1 − loss` calculation.
- **Inverter load bound:** daily energy, daily average power, concurrent
  running load, coincident surge, AC output rating, DC input power, and AC
  apparent power are separate quantities.
- **Input validation added:** the original had none — zero `solarHours`,
  negative values, `dutyCycle > 1` or efficiencies outside (0, 1] produced
  Infinity/NaN or silent nonsense. Inputs are validated with coded errors;
  invalid scenarios never produce results.
- **Numeric postconditions:** non-finite results, negative results, and unsafe
  integer component counts return coded errors. The CLI emits a nonzero error
  instead of JSON containing `null` for non-finite numbers.
- **Missing components are errors:** the original warned and zeroed all
  results; unknown panel/battery IDs now fail with a clear error.

## Installation

The CLI and library require **Node.js 18+**. There are no runtime dependencies.
Development tests use vitest 5 and require Node `^22.12 || ^24 || >=26`.

```sh
npm ci
npm run build
npm install -g .           # from this directory, after a clean build
# or run directly after building:
node dist/bin.js --help
```

`dist` is not checked in. When installing from a git checkout, perform a clean
`npm ci` and `npm run build` first so the package contains the compiled CLI and
library files. The package provides the `offgrid-plan` console script and a
library API.

## Usage

```sh
# Built-in fictional demo presets
offgrid-plan --list-presets
offgrid-plan --preset "Tiny Cabin"

# Your own scenario JSON
offgrid-plan --input scenario.json
```

Output is JSON with `results` (numbers rounded to 2 decimals where safe) and
`warnings`. Exit codes: `0` ok, `1` invalid scenario, calculation error, or
unknown preset, `2` usage error. Errors are written to stderr with coded error
identifiers.

### Showcase: Tiny Cabin

Run `offgrid-plan --preset "Tiny Cabin"` to estimate a fictional small cabin's needs. Example output excerpt from the verified release:

| Metric | Estimate |
|---|---:|
| AC demand | 590 Wh/day |
| DC demand | 655.56 Wh/day |
| Modeled delivered AC | 734.4 Wh/day |
| Array | 3 fictional 100 W panels |
| Required battery nameplate | 4.33 kWh |
| Modeled usable bank AC | 2160 Wh |
| Concurrent / surge load | 190 / 390 W |

These are synthetic estimates, not a component shopping list. The mathematical library can accept your own component catalog.

### Scenario JSON

```json
{
  "appliances": [
    {"name": "LED Lights", "watts": 10, "hours": 6, "dutyCycle": 1, "surgeWatts": 0, "powerFactor": 1}
  ],
  "autonomyDays": 2,
  "solarHours": 5,
  "systemVoltage": 12,
  "inverterEfficiency": 0.9,
  "solarSystemLosses": 0.2,
  "tempFactor": 1,
  "panelId": "demo-panel-100",
  "batteryId": "demo-batt-lifepo4-100-12"
}
```

Validation limits: at most 1000 appliances; `watts >= 0`, `0 <= hours <= 24`,
`0 <= dutyCycle <= 1`, optional `surgeWatts >= 0`, optional
`0 < powerFactor <= 1`, `autonomyDays > 0`, `0 < solarHours <= 24`,
`systemVoltage > 0`, `0 < inverterEfficiency <= 1`,
`0 <= solarSystemLosses < 1`, `tempFactor > 0`.
`panelId`/`batteryId` must reference entries of the catalog passed to the
library (the CLI uses the fictional demo catalog). Accepted scenarios must
also produce finite results, safe integer component counts and sufficient AC
energy at both the daily and autonomy boundaries.

### Worked 900 Wh example

For a fictional 900 Wh/day AC load, one day of autonomy, a 100 Ah/12 V battery
with `max_dod = 1` and `efficiency_roundtrip = 1`, 100 W panels, five sun hours,
zero solar losses and `inverterEfficiency = 0.5`:

- AC demand is 900 Wh; DC battery demand is `900 / 0.5 = 1800 Wh`.
- Required battery capacity is `1800 / 12 = 150 Ah`, so two 100 Ah batteries
  are selected. Their modeled usable AC energy is `2 · 100 · 12 · 1 · 0.5 =
  1200 Wh`, covering the 900 Wh autonomy demand.
- Required array power is `1800 / (1 · 5 · 1) = 360 W`, so four 100 W panels
  are selected. Solar-side DC yield is 2000 Wh and delivered AC energy is
  `min(2000 · 1 · 0.5, 1200) = 1000 Wh`, covering the daily 900 Wh demand.

Under the same idealized assumptions, one 100 Ah battery would provide only
600 Wh AC and is insufficient; the calculator selects a sufficient bank or
returns an error rather than approving that deficit.

## Library API

```ts
import {DEMO_CATALOG, plan, planSystem, validateScenario} from 'offgrid-power-planner'

const outcome = plan(scenarioJson, DEMO_CATALOG)
if (outcome.ok) console.log(outcome.results)
```

Use `plan` for unknown or user-supplied input. `planSystem` is the lower-level
pure calculation entrypoint and expects an already validated `SystemInput`;
it still defensively rejects incompatible voltage and invalid numeric
postconditions. You can pass your own `PlanCatalog` (panels and batteries) to
`plan` / `planSystem` / `validateScenario`.

## Fictional data

`DEMO_CATALOG` and `PRESETS` are invented for demonstrations. All ids start
with `demo-`, all model names start with `Demo`, and no prices, dimensions or
commercial offers are included.

## Source and extraction notes

Originally extracted from the public [Gridors project](https://github.com/rmlinas/gridors).

| Original source | Decision |
|---|---|
| `saitas/src/components/OffGridCalculator.jsx` | Calculation logic and preset structure reimplemented as a pure module (with the corrections above) |
| `saitas/src/components/ApplianceList.jsx`, `SystemParameters.jsx`, `SystemResults.jsx` | Reviewed; React UI not included in this extract |
| `saitas/src/data/solar_components.json` | Replaced with a clearly fictional demo catalog (no real or commercial data) |

Excluded from this extract: React UI components, Tailwind styling, Chart.js
visualizations (client-only dynamic imports), commercial article content,
photos and external product offers. A UI stage can be added separately if
needed.

## Development

```sh
npm ci
npm test           # vitest suite
npm run build      # TypeScript compile to dist/
```

The test suite covers hand-computed formula expectations, independent AC/DC
energy conservation, delivered-energy and autonomy-capacity checks,
efficiency/autonomy monotonicity, the 900 Wh counterexample, solar loss and
demand boundaries, duty-cycle and coincident-surge counterexamples,
power-factor separation, compatible battery-bank invariants, validation limits
and error codes, extreme numeric inputs, preset determinism, and CLI exit codes.
All fixtures are fictional.

## License

[MIT](LICENSE).
