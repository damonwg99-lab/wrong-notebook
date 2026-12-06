import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { noteErrorResponse } from '@/lib/notes/route-errors';
import { createNoteSchema, noteListQuerySchema } from '@/lib/notes/schemas';
import { createNote, listNotes } from '@/lib/notes/service';

const logger = createLogger('api:notes');

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = noteListQuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
        if (!parsed.success) return badRequest('INVALID_NOTE_QUERY', parsed.error.flatten());
        return NextResponse.json(await listNotes(user.id, parsed.data));
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error listing notes');
        return internalError('Failed to list notes');
    }
});

export const POST = withUser(async (req: Request, { user, session }: AuthenticatedContext) => {
    try {
        const parsed = createNoteSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_NOTE', parsed.error.flatten());
        return NextResponse.json(await createNote(user.id, session.user.id ?? user.id, parsed.data), { status: 201 });
    } catch (error) {
        const known = noteErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error creating note');
        return internalError('Failed to create note');
    }
});
