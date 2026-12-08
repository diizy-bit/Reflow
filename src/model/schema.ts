import type { Process } from './types'

export const SCHEMA_VERSION = 'reflow-process/1'

export const PROCESS_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'https://reflow.example/schema/process.json',
  title: 'Reflow Process',
  type: 'object',
  required: ['id', 'name', 'steps'],
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'title', 'owner', 'system', 'type', 'durationMinutes', 'inputs', 'outputs'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          owner: { type: 'string' },
          system: { type: 'string' },
          type: {
            type: 'string',
            enum: ['task', 'approval', 'decision', 'payment', 'communication', 'automated'],
          },
          durationMinutes: { type: 'number', minimum: 0 },
          inputs: { type: 'array', items: { type: 'string' } },
          outputs: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
} as const

export function processToJson(process: Process): string {
  return JSON.stringify({ schema: SCHEMA_VERSION, ...process }, null, 2)
}

export function processFromJson(text: string): Process {
  const parsed = JSON.parse(text) as Record<string, unknown>
  const process = (parsed.process ?? parsed) as Process
  if (!process || !Array.isArray(process.steps)) {
    throw new Error('Not a Reflow process: missing steps array')
  }
  return process
}
