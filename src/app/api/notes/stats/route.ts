import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { getNoteStats } from '@/lib/notes/service';

const logger = createLogger('api:notes:stats');

export const GET = withUser(async (_req: Request, { user }: AuthenticatedContext) => {
    try {
        return NextResponse.json(await getNoteStats(user.id));
    } catch (error) {
        logger.error({ error }, 'Error loading note stats');
        return internalError('Failed to load note stats');
    }
});
