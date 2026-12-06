export interface VocabBookSummary {
    id: string;
    name: string;
    stage: string;
    subjectKey: string;
    gradeSemester: string | null;
    newPerDay: number;
    desiredRetention: number;
    wordCount: number;
    newCount: number;
    dueCount: number;
    createdAt: string;
    updatedAt: string;
}

export interface VocabWordItem {
    id: string;
    bookId: string;
    lemma: string;
    surface: string;
    phonetic: string | null;
    pos: string | null;
    meaningZh: string;
    meaningEn: string | null;
    exampleEn: string | null;
    exampleZh: string | null;
    sourceErrorItemId: string | null;
    sourceText: string | null;
    status: 'new' | 'learning' | 'review' | 'mastered' | 'suspended' | string;
    isLeech: boolean;
    encounterCount: number;
    dueAt: string | null;
    stability: number | null;
    difficulty: number | null;
    reps: number;
    lapses: number;
    lastReviewedAt: string | null;
    masteredAt: string | null;
    createdAt: string;
    updatedAt: string;
    tags?: Array<{ id: string; name: string; subject: string }>;
    bookName?: string;
}

export interface VocabWordListResponse {
    items: VocabWordItem[];
    total: number;
    page: number;
    pageSize: number;
}

export interface VocabDueQueue {
    newCount: number;
    dueCount: number;
    total: number;
    words: VocabWordItem[];
}

export interface VocabCandidate {
    surface: string;
    lemma: string;
    phonetic: string | null;
    pos: string | null;
    meaningZh: string;
    tags: string[];
    occurrences: number;
    inGrade: boolean;
    exampleEn: string | null;
    exampleZh: string | null;
    sourceText: string | null;
}

export interface VocabExtractResponse {
    candidates: VocabCandidate[];
    textLength: number;
}

export interface VocabLookup {
    word: string;
    lemma: string;
    phonetic: string | null;
    pos: string | null;
    meaningZh: string;
    tags: string[];
    frq: number | null;
    isCore: boolean;
}

export interface VocabStats {
    total: number;
    new: number;
    learning: number;
    review: number;
    mastered: number;
    leech: number;
    dueToday: number;
    reviewedToday: number;
    streak: number;
}
