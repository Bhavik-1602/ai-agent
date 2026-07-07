/**
 * lib/tools/implementations/web-search.ts
 *
 * Mock web search tool for development.
 * In production, this can be integrated with Tavily, Brave Search, or Google Search API.
 */

import { AgentTool } from '../types';

export const webSearchTool: AgentTool = {
  definition: {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the web for real-time information, news, current events, or general knowledge.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query to execute, e.g. "Next.js 15 features" or "weather in Mumbai"',
          },
        },
        required: ['query'],
      },
    },
  },
  execute: async (args) => {
    const { query } = args;
    if (typeof query !== 'string') {
      throw new Error('Query must be a string');
    }

    // High quality mock search results for common developer queries
    const mockDb: Record<string, Array<{ title: string; url: string; snippet: string }>> = {
      'next.js 15': [
        {
          title: 'Next.js 15 Release Notes',
          url: 'https://nextjs.org/blog/next-15',
          snippet: 'Next.js 15 features React 19 support, Server Actions security updates, new caching defaults (uncached by default), and static page generation improvements using Turbopack.',
        },
        {
          title: 'Upgrading to Next.js 15',
          url: 'https://nextjs.org/docs/app/migrating/upgrading',
          snippet: 'A step-by-step guide for migrating from Next.js 14 to Next.js 15. Covers breaking changes like middleware changes, async params, and compiler configuration.',
        },
      ],
      'react 19': [
        {
          title: 'What is New in React 19',
          url: 'https://react.dev/blog/2024/12/05/react-19',
          snippet: 'React 19 introduces actions for data fetching and mutations, the new use() hook for reading promises and context, Server Components, and document metadata support natively.',
        },
      ],
    };

    const lowercaseQuery = query.toLowerCase();
    let results = [
      {
        title: `Search results for: ${query}`,
        url: `https://mocksearch.engine/search?q=${encodeURIComponent(query)}`,
        snippet: `Mock search results for "${query}". In production, integrate this tool with Tavily, Brave Search, or Google Custom Search APIs in lib/tools/implementations/web-search.ts.`,
      },
    ];

    // Check if we have pre-configured mocks
    for (const key of Object.keys(mockDb)) {
      if (lowercaseQuery.includes(key)) {
        results = [...mockDb[key], ...results];
        break;
      }
    }

    return JSON.stringify({ query, results });
  },
};
