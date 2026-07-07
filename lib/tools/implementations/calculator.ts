/**
 * lib/tools/implementations/calculator.ts
 *
 * Safe calculator tool using a mathematical parser.
 * Supports basic operators (+, -, *, /, ^, %, parentheses).
 */

import { AgentTool } from '../types';

export const calculatorTool: AgentTool = {
  definition: {
    type: 'function',
    function: {
      name: 'calculate',
      description: 'Evaluate a mathematical expression. Supports basic arithmetic operators (+, -, *, /, ^, %, parentheses).',
      parameters: {
        type: 'object',
        properties: {
          expression: {
            type: 'string',
            description: 'The mathematical expression to evaluate, e.g. "(12 + 3) * 4 / 2"',
          },
        },
        required: ['expression'],
      },
    },
  },
  execute: async (args) => {
    const { expression } = args;
    if (typeof expression !== 'string') {
      throw new Error('Expression must be a string');
    }

    // Sanitize input to prevent code injection (only allow math characters)
    const sanitized = expression.replace(/[^0-9+\-*/().\s^%]/g, '');

    try {
      // Safe evaluation using Function constructor but restricted to mathematical context
      // We also replace '^' with '**' for exponentiation
      const formatted = sanitized.replace(/\^/g, '**');
      
      // Let's run a basic validation to ensure it doesn't contain any malicious sequences
      if (/[\d.]+\s+[\d.]+/g.test(formatted)) {
        throw new Error('Invalid spacing/tokens in expression');
      }

      // Evaluate expression
      const result = new Function(`return (${formatted})`)();
      
      if (typeof result !== 'number' || isNaN(result) || !isFinite(result)) {
        throw new Error('Expression did not resolve to a valid number');
      }

      return JSON.stringify({ expression, result });
    } catch (error) {
      return JSON.stringify({
        error: error instanceof Error ? error.message : 'Invalid expression format',
      });
    }
  },
};
