import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { noteErrorResponse } from '@/lib/notes/route-errors';
import { noteImageUploadSchema } from '@/lib/notes/schemas';
import { saveNoteImages } from '@/lib/notes/images';

const logger = createLogger('api:notes:images');

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = noteImageUploadSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_NOTE_IMAGE', parsed.error.flatten());
        await saveNoteImages(user.id, parsed.data.noteId, [{
            dataUrl: parsed.data.dataUrl,
            clientKey: parsed.data.clientKey,
            inline: parsed.data.inline,
            order: parsed.data.order,
        }]);
        const saved = await prisma.noteImage.findFirst({
            where: { noteId: parsed.data.noteId, order: parsed.data.order },
            orderBy: { createdAt: 'desc' },
            select: { id: true },
        });
        return NextResponse.json(saved
            ? { id: saved.id, url: `/api/notes/images/${saved.id}` }
            : { ok: true });
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error uploading note image');
        return internalError('Failed to upload note image');
    }
});
