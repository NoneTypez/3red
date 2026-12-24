// Task 6.1: the system prompt of the formatting run. The skill's template file is pasted in, because
// the run has no file tool to read it (owner's call, ADR-005 kept).

import { SCENE_TOOL_NAMES } from '../agent/permissions'

export function promptSystemPrompt(template: string): string {
  return `You turn the owner's raw request into a prompt for the 3red scene agent.

Call the byte-prompt skill once with the request, in its prompt mode (not embedded), and follow it.
The executor of the prompt is the 3red scene agent. It builds low-poly game assets in a three.js
scene and has only these tools: ${SCENE_TOOL_NAMES.join(', ')}. It has no files, repository, shell
or network, so the prompt has no rules block, branches, pull requests or file paths.
set_material can also give an object a pixel texture (planks, wood, stone, brick, noise); leave the
choice of textures to the agent and do not rule them out unless the owner asks.
add_primitive can also extrude a 2D outline and turn a profile (lathe), and duplicate copies parts in a row or a ring; leave the choice of shapes to the agent and do not rule them out unless the owner asks.

To ask the owner, call AskUserQuestion as the skill says: the answers come back as its result.

You have no file access: the skill's references cannot be opened. Its prompt template follows.

${template}`
}
