import fs from 'node:fs'
import {DEMO_CATALOG} from './catalog.js'
import {plan} from './index.js'
import {PRESETS} from './presets.js'
import type {PlanOutcome} from './types.js'

const USAGE = `Usage: offgrid-plan [options]

A deterministic off-grid solar power planning calculator.
Results are planning estimates only, not a certified electrical design.
The built-in catalog and presets are fictional demonstration data.

Options:
  --preset NAME     Use a built-in fictional demo preset
  --input FILE      Read a scenario JSON file
  --list-presets    List built-in preset names
  -h, --help        Show this help

Output: JSON planning results on stdout; warnings are included in the output.
Errors are printed to stderr.

Exit codes: 0 ok, 1 invalid scenario or unknown preset, 2 usage error.`

interface CliOptions {
  preset?: string
  input?: string
  listPresets: boolean
}

function parseArguments(argv: string[]): CliOptions | null {
  const options: CliOptions = {listPresets: false}
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--preset') {
      const value = argv[++index]
      if (value === undefined) return null
      options.preset = value
    } else if (arg === '--input') {
      const value = argv[++index]
      if (value === undefined) return null
      options.input = value
    } else if (arg === '--list-presets') {
      options.listPresets = true
    } else if (arg.startsWith('-')) {
      return null
    } else {
      return null
    }
  }
  return options
}

function round2(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER / 100) return value
  return Math.round(value * 100) / 100
}

function printOutcome(outcome: PlanOutcome): boolean {
  const results = outcome.results
  if (!results) return false
  const rounded: Record<string, number> = {}
  for (const [key, value] of Object.entries(results)) {
    const numericValue = value as number
    if (!Number.isFinite(numericValue)) return false
    const roundedValue = round2(numericValue)
    if (!Number.isFinite(roundedValue)) return false
    rounded[key] = roundedValue
  }
  console.log(JSON.stringify({results: rounded, warnings: outcome.warnings}, null, 2))
  return true
}

export function main(argv: string[] = process.argv.slice(2)): number {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(USAGE)
    return 0
  }
  const options = parseArguments(argv)
  if (!options) {
    console.error(`error: invalid arguments\n${USAGE}`)
    return 2
  }
  if (options.listPresets) {
    for (const name of Object.keys(PRESETS)) console.log(name)
    return 0
  }
  if ((options.preset === undefined) === (options.input === undefined)) {
    console.error(`error: provide exactly one of --preset or --input\n${USAGE}`)
    return 2
  }

  let scenario: unknown
  if (options.preset !== undefined) {
    const preset = PRESETS[options.preset]
    if (!preset) {
      console.error(`error: unknown preset: ${options.preset}. Available: ${Object.keys(PRESETS).join(', ')}`)
      return 1
    }
    scenario = preset
  } else if (options.input !== undefined) {
    let raw: string
    try {
      raw = fs.readFileSync(options.input, 'utf8')
    } catch (error) {
      console.error(`error: cannot read ${options.input}: ${(error as Error).message}`)
      return 1
    }
    try {
      scenario = JSON.parse(raw)
    } catch (error) {
      console.error(`error: invalid JSON in ${options.input}: ${(error as Error).message}`)
      return 1
    }
  }

  const outcome = plan(scenario, DEMO_CATALOG)
  for (const error of outcome.errors) console.error(`error: ${error.code}: ${error.message}`)
  if (!outcome.ok || !outcome.results) return 1
  if (!printOutcome(outcome)) {
    console.error('error: NON_FINITE_RESULT: refusing to print non-finite results')
    return 1
  }
  return 0
}
