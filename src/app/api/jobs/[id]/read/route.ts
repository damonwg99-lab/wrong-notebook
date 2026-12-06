import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { markJobRead } from '@/lib/jobs/runner';

const logger = createLogger('api:job:read');
type RouteContext = { params: Promise<{ id: string }> };

export const POST = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        return NextResponse.json({ ok: await markJobRead(user.id, id) });
    } catch (error) {
        logger.error({ error }, 'Error marking async job read');
        return internalError('Failed to mark async job read');
    }
});
