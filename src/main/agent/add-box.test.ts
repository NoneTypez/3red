import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { AgentEvent } from '../../shared/ipc'
import { createSceneTools } from './add-box'

function setup() {
  const events: AgentEvent[] = []
  let n = 0
  const tools = createSceneTools({ emit: (e) => events.push(e), newId: () => `box-${++n}` })
  return { tools, events }
}

const args = {
  name: 'Crate',
  width: 1,
  height: 2,
  depth: 1,
  position: undefined,
  rotation: undefined,
  color: '#8a9a5b'
}

describe('add_box', () => {
  it('adds a box resting on the grid and emits the new scene', async () => {
    const { tools, events } = setup()
    const result = await tools.addBox.handler(args, undefined)

    const box = {
      id: 'box-1',
      name: 'Crate',
      geometry: { kind: 'box', width: 1, height: 2, depth: 1 },
      position: [0, 1, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#8a9a5b'
    }
    expect(tools.scene().objects).toEqual([box])
    expect(events).toEqual([{ type: 'scene', scene: { objects: [box] } }])
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: 'Added box "Crate" with id "box-1".' }])
  })

  it('uses the given position and rotation', async () => {
    const { tools } = setup()
    await tools.addBox.handler({ ...args, position: [2, 0, -1], rotation: [0, 1.5, 0] }, undefined)
    expect(tools.scene().objects[0]).toMatchObject({ position: [2, 0, -1], rotation: [0, 1.5, 0] })
  })

  it('returns a scene error to the agent and leaves the scene unchanged', async () => {
    const events: AgentEvent[] = []
    const tools = createSceneTools({ emit: (e) => events.push(e), newId: () => 'same' })
    await tools.addBox.handler(args, undefined)
    const result = await tools.addBox.handler(args, undefined)

    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      { type: 'text', text: 'An object with id "same" already exists.' }
    ])
    expect(tools.scene().objects).toHaveLength(1)
    expect(events).toHaveLength(1)
  })

  it('still reports success when the scene event cannot be sent', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tools = createSceneTools({
      emit: () => {
        throw new Error('Object has been destroyed')
      },
      newId: () => 'box-1'
    })
    const result = await tools.addBox.handler(args, undefined)

    expect(result.isError).toBeUndefined()
    expect(tools.scene().objects).toHaveLength(1)
    expect(error).toHaveBeenCalledOnce()
    error.mockRestore()
  })

  it('is served by the in-process scene MCP server', () => {
    const { tools } = setup()
    expect(tools.server).toMatchObject({ type: 'sdk', name: 'scene' })
  })

  it('has an input schema the SDK can turn into JSON Schema', () => {
    const { tools } = setup()
    const json = z.toJSONSchema(z.object(tools.addBox.inputSchema))
    expect(json.required).toEqual(['name', 'width', 'height', 'depth', 'color'])
  })

  it('marks no input field readOnly, so the model may set position and rotation', () => {
    const { tools } = setup()
    const json = JSON.stringify(z.toJSONSchema(z.object(tools.addBox.inputSchema)))
    expect(json).not.toContain('readOnly')
  })
})
