/**
 * Tests for the file-backed shared map store (src/mcp/fileStore.ts).
 *
 * The store is the bridge between the web app and the MCP server:
 * one portable-JSON file per map in `maps/`, plus the bundled samples.
 * Tests use a temp directory — never the real `maps/`.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFileMapStore } from '../fileStore'
import { processToJson } from '../../model/schema'
import type { Process } from '../../model/types'

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), 'reflow-maps-'))
}

function payProcess(): Process {
  return {
    id: 'pay-test',
    name: 'Pay Test',
    description: '',
    steps: [
      { id: 'p-0', title: 'Agreement signed', owner: 'Sales', system: 'DocuSign', type: 'approval', durationMinutes: 30, inputs: ['proposal'], outputs: ['signed agreement'] },
      { id: 'p-1', title: 'Pay the client 100,000', owner: 'Finance', system: 'Bank', type: 'payment', durationMinutes: 30, inputs: ['signed agreement'], outputs: ['payment sent'] },
    ],
  }
}

describe('createFileMapStore', () => {
  it('lists the four samples when the directory is empty', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      expect(store.list().map((m) => m.id)).toEqual([
        'ai-consulting-engagement',
        'client-onboarding',
        'order-fulfillment',
        'content-approval',
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reads a real map file dropped into the directory, no restart needed', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      expect(store.list().map((m) => m.id)).not.toContain('pay-test')
      writeFileSync(path.join(dir, 'pay-test.json'), processToJson(payProcess()), 'utf8')
      expect(store.list().map((m) => m.id)).toContain('pay-test')
      expect(store.get('pay-test').steps[1].title).toBe('Pay the client 100,000')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('a file with a sample id wins over the bundled sample', () => {
    const dir = tempDir()
    try {
      const edited: Process = {
        id: 'client-onboarding',
        name: 'Client Onboarding (edited)',
        description: '',
        steps: [],
      }
      writeFileSync(path.join(dir, 'client-onboarding.json'), processToJson(edited), 'utf8')
      const store = createFileMapStore(dir)
      expect(store.get('client-onboarding').name).toBe('Client Onboarding (edited)')
      expect(store.list().filter((m) => m.id === 'client-onboarding')).toHaveLength(1)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('save writes maps/<id>.json and a later read sees it', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      const written = store.save(payProcess())
      expect(written).toBe(path.join(dir, 'pay-test.json'))
      const onDisk = JSON.parse(readFileSync(written, 'utf8')) as { schema: string; id: string }
      expect(onDisk.schema).toBe('reflow-process/1')
      expect(store.get('pay-test').name).toBe('Pay Test')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('save refuses ids that are not safe filenames', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      expect(() =>
        store.save({ ...payProcess(), id: '../escape' }),
      ).toThrow('Cannot save map id')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('an invalid file is skipped on list and throws a clear error on get', () => {
    const dir = tempDir()
    try {
      writeFileSync(path.join(dir, 'broken.json'), '{not json', 'utf8')
      writeFileSync(path.join(dir, 'pay-test.json'), processToJson(payProcess()), 'utf8')
      const store = createFileMapStore(dir)
      // Server keeps working; the bad file just isn't listed.
      expect(store.list().map((m) => m.id)).toContain('pay-test')
      expect(() => store.get('broken')).toThrow('Unknown map "broken"')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('throws for an unknown map id, naming the known ids', () => {
    const dir = tempDir()
    try {
      const store = createFileMapStore(dir)
      expect(() => store.get('no-such-map')).toThrow('Unknown map "no-such-map"')
      expect(() => store.get('no-such-map')).toThrow('client-onboarding')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
