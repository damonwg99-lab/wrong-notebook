export class NoteNotFoundError extends Error {
    constructor(message = 'Note not found') {
        super(message);
        this.name = 'NoteNotFoundError';
    }
}

export class NoteValidationError extends Error {
    constructor(message = 'Invalid note') {
        super(message);
        this.name = 'NoteValidationError';
    }
}
