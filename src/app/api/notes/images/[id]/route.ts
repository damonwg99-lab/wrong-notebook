import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError, notFound } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { noteErrorResponse } from '@/lib/notes/route-errors';
import { deleteNoteImage, getNoteImage } from '@/lib/notes/images';

const logger = createLogger('api:notes:image');

type RouteContext = { params: Promise<{ id: string }> };

export const GET = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const image = await getNoteImage(user.id, id);
        if (!image) return notFound('Image not found');
        return new Response(new Uint8Array(image.buffer), {
            headers: {
                'Content-Type': image.mimeType,
                'Content-Length': String(image.buffer.byteLength),
                'Cache-Control': 'private, max-age=31536000, immutable',
                'Content-Disposition': 'inline; filename="note-image"',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; sandbox",
            },
        });
    } catch (error) {
        logger.error({ error }, 'Error reading note image');
        return internalError('Failed to read note image');
    }
});

export const DELETE = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        await deleteNoteImage(user.id, id);
        return NextResponse.json({ ok: true });
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error deleting note image');
        return internalError('Failed to delete note image');
    }
});
