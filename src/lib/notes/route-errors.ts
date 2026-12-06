import type { NextResponse } from 'next/server';
import { badRequest, notFound } from '@/lib/api-errors';
import { NoteNotFoundError, NoteValidationError } from './errors';

export function noteErrorResponse(error: unknown): NextResponse | null {
    if (error instanceof NoteNotFoundError) return notFound(error.message);
    if (error instanceof NoteValidationError) return badRequest(error.message);
    return null;
}
