/**
 * app/api/files/index/route.ts
 *
 * Why this file exists:
 *   When a user uploads a file via the frontend, the file is uploaded directly
 *   to Supabase Storage. Once uploaded, the frontend triggers this API route to
 *   index the file contents into our vector DB for retrieval.
 *
 * What it does:
 *   1. Authenticate user.
 *   2. Download the uploaded file from Supabase storage on the server.
 *   3. Parse, chunk, and insert vector embeddings into pgvector.
 *   4. Log file metadata in `uploaded_files` table.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { indexDocument } from '@/lib/rag/extractor';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  // ─── 1. Authenticate ────────────────────────────────────────────────────────
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // ─── 2. Parse & Validate Request Body ───────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const b = body as Record<string, unknown>;
  const { filePath, fileName, fileType, size } = b;

  if (
    typeof filePath !== 'string' ||
    typeof fileName !== 'string' ||
    typeof fileType !== 'string' ||
    typeof size !== 'number'
  ) {
    return NextResponse.json({ error: 'Missing file metadata properties' }, { status: 400 });
  }

  try {
    // ─── 3. Download from Supabase Storage ─────────────────────────────────────
    const { data: fileData, error: downloadError } = await supabase.storage
      .from('agent-files')
      .download(filePath);

    if (downloadError || !fileData) {
      throw new Error(`Failed to download file from storage: ${downloadError?.message || 'Empty file'}`);
    }

    // Convert Blob to ArrayBuffer and Buffer
    const arrayBuffer = await fileData.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // ─── 4. Index File Contents in Vector DB (RAG) ─────────────────────────────
    const { chunksIndexed } = await indexDocument(user.id, fileName, buffer, fileType);

    // ─── 5. Log file record in database ────────────────────────────────────────
    const fileRecord = await prisma.uploadedFile.create({
      data: {
        userId: user.id,
        fileName,
        fileType,
        filePath,
        size,
      },
    });

    return NextResponse.json({
      status: 'SUCCESS',
      message: 'File indexed successfully',
      fileId: fileRecord.id,
      chunksIndexed,
    });
  } catch (error) {
    console.error('[files/index] Indexing error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to index file' },
      { status: 500 }
    );
  }
}
