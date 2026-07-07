/**
 * lib/tools/implementations/notes.ts
 *
 * Notes tools that allow the AI Agent to read and write notes to local files.
 * This simulates a persistent workspace notes storage.
 */

import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from '../types';

const NOTES_DIR = path.join(process.cwd(), 'workspace_notes');

// Helper to ensure notes directory exists
function ensureNotesDir() {
  if (!fs.existsSync(NOTES_DIR)) {
    fs.mkdirSync(NOTES_DIR, { recursive: true });
  }
}

export const createNoteTool: AgentTool = {
  definition: {
    type: 'function',
    function: {
      name: 'create_note',
      description: 'Create a new text note or document in the workspace.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'The filename or title of the note (e.g. "todo_list.md" or "meeting_minutes")',
          },
          content: {
            type: 'string',
            description: 'The complete text content of the note.',
          },
        },
        required: ['title', 'content'],
      },
    },
  },
  execute: async (args) => {
    const { title, content } = args;
    if (typeof title !== 'string' || typeof content !== 'string') {
      throw new Error('Title and content must be strings');
    }

    ensureNotesDir();

    // Sanitize title to prevent path traversal
    const safeTitle = path.basename(title).replace(/[^a-zA-Z0-9_\-.]/g, '_');
    const filename = safeTitle.endsWith('.md') && !safeTitle.endsWith('.txt') ? safeTitle : `${safeTitle}.md`;
    const filePath = path.join(NOTES_DIR, filename);

    try {
      fs.writeFileSync(filePath, content, 'utf8');
      return JSON.stringify({
        status: 'SUCCESS',
        message: `Successfully created note "${filename}"`,
        path: filePath,
      });
    } catch (error) {
      return JSON.stringify({
        status: 'FAILED',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
};

export const readNotesTool: AgentTool = {
  definition: {
    type: 'function',
    function: {
      name: 'read_notes',
      description: 'List all notes in the workspace or read the contents of a specific note.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Optional title of the note to read. If omitted, lists all available notes.',
          },
        },
      },
    },
  },
  execute: async (args) => {
    const { title } = args;
    ensureNotesDir();

    try {
      if (title && typeof title === 'string') {
        const safeTitle = path.basename(title);
        const filePath = path.join(NOTES_DIR, safeTitle);

        if (!fs.existsSync(filePath)) {
          // Check if it exists with .md extension
          const mdPath = `${filePath}.md`;
          if (fs.existsSync(mdPath)) {
            const content = fs.readFileSync(mdPath, 'utf8');
            return JSON.stringify({ title: `${safeTitle}.md`, content });
          }
          throw new Error(`Note "${safeTitle}" not found`);
        }

        const content = fs.readFileSync(filePath, 'utf8');
        return JSON.stringify({ title: safeTitle, content });
      }

      // List all notes
      const files = fs.readdirSync(NOTES_DIR);
      const notesList = files.map((file) => {
        const stats = fs.statSync(path.join(NOTES_DIR, file));
        return {
          title: file,
          sizeBytes: stats.size,
          lastModified: stats.mtime,
        };
      });

      return JSON.stringify({
        notes: notesList,
        count: notesList.length,
      });
    } catch (error) {
      return JSON.stringify({
        status: 'FAILED',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
};
