/**
 * lib/tools/implementations/generate-image.ts
 *
 * Why this file exists:
 *   Exposes Google's Imagen 3 model as an executable tool for the AI Agent.
 *   Generates JPEGs from text prompts and stores them in the local public folder.
 */

import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from '../types';
import { getGeminiClient } from '@/lib/gemini/client';

const IMAGES_DIR = path.join(process.cwd(), 'public', 'generated');

// Ensure image storage directory exists
function ensureImagesDir() {
  if (!fs.existsSync(IMAGES_DIR)) {
    fs.mkdirSync(IMAGES_DIR, { recursive: true });
  }
}

export const generateImageTool: AgentTool = {
  definition: {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Generate a photorealistic or creative image from a detailed text description (prompt). Always returns a markdown image link to display it.',
      parameters: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: 'A detailed prompt describing what the image should look like (e.g. "A red sports car driving in a rainy neon cyberpunk city, photorealistic, 4k")',
          },
        },
        required: ['prompt'],
      },
    },
  },
  execute: async (args) => {
    const { prompt } = args;
    if (typeof prompt !== 'string') {
      throw new Error('Prompt must be a string');
    }

    try {
      // 1. Call Google Imagen 4 API
      const response = await getGeminiClient().models.generateImages({
        model: 'imagen-4.0-generate-001',
        prompt: prompt,
        config: {
          numberOfImages: 1,
          outputMimeType: 'image/jpeg',
          aspectRatio: '1:1',
        },
      });

      // 2. Locate generated image bytes (handle camelCase vs snake_case naming safe-guards)
      let base64Bytes: string | undefined;

      const genImages = (response as any).generatedImages || (response as any).generated_images;
      if (genImages && genImages[0]) {
        const imgObj = genImages[0].image;
        base64Bytes = imgObj?.imageBytes || imgObj?.image_bytes;
      }

      if (!base64Bytes) {
        throw new Error('No image data returned from Google Imagen API');
      }

      // 3. Save the image to public assets directory
      ensureImagesDir();
      const filename = `${crypto.randomUUID()}.jpg`;
      const filePath = path.join(IMAGES_DIR, filename);
      const buffer = Buffer.from(base64Bytes, 'base64');

      fs.writeFileSync(filePath, buffer);

      // 4. Return relative URL (served statically by Next.js)
      const relativeUrl = `/generated/${filename}`;
      return JSON.stringify({
        status: 'SUCCESS',
        imageUrl: relativeUrl,
        prompt: prompt,
        message: `Successfully generated image. Output format: ![${prompt}](${relativeUrl})`,
      });
    } catch (error) {
      console.error('[generate-image] Generation failed:', error);
      return JSON.stringify({
        status: 'FAILED',
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
};
