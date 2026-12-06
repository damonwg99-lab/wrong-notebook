/** 生词 service 的业务错误：由路由映射为 404/409/400。 */
export class VocabNotFoundError extends Error {
    constructor(message = 'Not found') {
        super(message);
        this.name = 'VocabNotFoundError';
    }
}

export class VocabConflictError extends Error {
    constructor(message = 'Already exists') {
        super(message);
        this.name = 'VocabConflictError';
    }
}

export class VocabValidationError extends Error {
    constructor(message = 'Invalid input') {
        super(message);
        this.name = 'VocabValidationError';
    }
}
