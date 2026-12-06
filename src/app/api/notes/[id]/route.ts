import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { noteErrorResponse } from '@/lib/notes/route-errors';
import { updateNoteSchema } from '@/lib/notes/schemas';
import { deleteNote, getNote, updateNote } from '@/lib/notes/service';

const logger = createLogger('api:note');

type RouteContext = { params: Promise<{ id: string }> };

export const GET = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        return NextResponse.json(await getNote(user.id, id));
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error fetching note');
        return internalError('Failed to fetch note');
    }
});

export const PATCH = withUser(async (req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const parsed = updateNoteSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_NOTE', parsed.error.flatten());
        return NextResponse.json(await updateNote(user.id, id, parsed.data));
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error updating note');
        return internalError('Failed to update note');
    }
});

export const DELETE = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        await deleteNote(user.id, id);
        return NextResponse.json({ ok: true });
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error deleting note');
        return internalError('Failed to delete note');
    }
});
