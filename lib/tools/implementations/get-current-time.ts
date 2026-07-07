/**
 * lib/tools/implementations/get-current-time.ts
 *
 * Current time tool to provide the AI Agent with the user's current local time.
 */

import { AgentTool } from '../types';

export const getCurrentTimeTool: AgentTool = {
  definition: {
    type: 'function',
    function: {
      name: 'get_current_time',
      description: 'Get the current local date, time, and timezone information.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  execute: async () => {
    const now = new Date();
    return JSON.stringify({
      formatted: now.toString(),
      iso: now.toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      localTime: now.toLocaleTimeString(),
      localDate: now.toLocaleDateString(),
    });
  },
};
