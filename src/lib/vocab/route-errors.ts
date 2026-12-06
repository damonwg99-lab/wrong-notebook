import type { NextResponse } from 'next/server';
import { badRequest, conflict, notFound } from '@/lib/api-errors';
import { VocabConflictError, VocabNotFoundError, VocabValidationError } from './errors';

/** 把生词 service 的业务错误映射为 API 响应；非业务错误返回 null，由路由按 500 处理。 */
export function vocabErrorResponse(error: unknown): NextResponse | null {
    if (error instanceof VocabNotFoundError) return notFound(error.message);
    if (error instanceof VocabConflictError) return conflict(error.message);
    if (error instanceof VocabValidationError) return badRequest(error.message);
    return null;
}
