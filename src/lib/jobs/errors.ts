/** 任务输入/业务归属校验失败，API 返回 400 */
export class AsyncJobValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'AsyncJobValidationError';
    }
}

/** AI 配额拒绝，直接返回 consumeAiQuota 生成的响应 */
export class AsyncJobQuotaError extends Error {
    constructor(public readonly response: Response) {
        super('AI quota rejected');
        this.name = 'AsyncJobQuotaError';
    }
}
