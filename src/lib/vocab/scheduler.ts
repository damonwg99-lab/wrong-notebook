import "server-only";

import { createEmptyCard, fsrs, Rating, State } from "ts-fsrs";
import type { Card, Grade } from "ts-fsrs";

export type ReviewRating = "again" | "hard" | "good" | "easy";

export interface VocabCardState {
    due: Date;
    stability: number;
    difficulty: number;
    elapsedDays: number;
    scheduledDays: number;
    reps: number;
    lapses: number;
    lastReviewedAt: Date | null;
    state: "new" | "learning" | "review" | "relearning";
}

export interface VocabReviewLogState {
    rating: ReviewRating;
    previousDueAt: Date | null;
    nextDueAt: Date;
    intervalDays: number;
    stability: number;
    difficulty: number;
    elapsedDays: number;
    scheduledDays: number;
    state: string;
}

const RATING_MAP: Record<ReviewRating, Grade> = {
    again: Rating.Again,
    hard: Rating.Hard,
    good: Rating.Good,
    easy: Rating.Easy,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 方案的数据模型只持久化 due/stability/difficulty/elapsedDays/scheduledDays/reps/lapses，
 * 没有 learning_steps。这里关闭短期学习步骤，避免因无法恢复 learning_steps 导致每次复习都从
 * 第一步重新开始；长期 FSRS 调度不受影响。
 */
const schedulerCache = new Map<number, ReturnType<typeof fsrs>>();

function getScheduler(desiredRetention: number) {
    const key = Math.round(desiredRetention * 1000) / 1000;
    const cached = schedulerCache.get(key);
    if (cached) return cached;
    const created = fsrs({
        request_retention: key,
        enable_short_term: false,
        maximum_interval: 36500,
    });
    schedulerCache.set(key, created);
    return created;
}

function statusToCardState(status: string): VocabCardState["state"] {
    switch (status) {
        case "learning":
            return "learning";
        case "review":
        case "mastered":
        case "suspended":
            return "review";
        case "relearning":
            return "relearning";
        default:
            return "new";
    }
}

function statusToState(status: string): State {
    switch (status) {
        case "learning":
            return State.Learning;
        case "review":
        case "mastered":
        case "suspended":
            return State.Review;
        case "relearning":
            return State.Relearning;
        default:
            return State.New;
    }
}

function stateToStatus(state: State): VocabCardState["state"] {
    switch (state) {
        case State.Learning:
            return "learning";
        case State.Review:
            return "review";
        case State.Relearning:
            return "relearning";
        default:
            return "new";
    }
}

function fromFsrsCard(card: Card): VocabCardState {
    return {
        due: card.due,
        stability: card.stability,
        difficulty: card.difficulty,
        elapsedDays: 0,
        scheduledDays: card.scheduled_days,
        reps: card.reps,
        lapses: card.lapses,
        lastReviewedAt: card.last_review ?? null,
        state: stateToStatus(card.state),
    };
}

function toFsrsCard(card: VocabCardState): Card {
    return {
        due: card.due,
        stability: card.stability,
        difficulty: card.difficulty,
        scheduled_days: card.scheduledDays,
        reps: card.reps,
        lapses: card.lapses,
        learning_steps: 0,
        state: statusToState(card.state),
        last_review: card.lastReviewedAt ?? undefined,
    };
}

/** 新词：due=now，状态 new。 */
export function createVocabCard(now: Date): VocabCardState {
    return fromFsrsCard(createEmptyCard(now));
}

/** 把 VocabWord 的持久化字段还原成调度卡。 */
export function toVocabCardState(row: {
    dueAt: Date | null;
    stability: number | null;
    difficulty: number | null;
    elapsedDays: number;
    scheduledDays: number;
    reps: number;
    lapses: number;
    lastReviewedAt: Date | null;
    status: string;
}): VocabCardState {
    return {
        due: row.dueAt ?? new Date(),
        stability: row.stability ?? 0,
        difficulty: row.difficulty ?? 0,
        elapsedDays: row.elapsedDays,
        scheduledDays: row.scheduledDays,
        reps: row.reps,
        lapses: row.lapses,
        lastReviewedAt: row.lastReviewedAt,
        state: statusToCardState(row.status),
    };
}

/** 提交一次评分，返回下一次卡片状态和可写入 VocabReviewLog 的字段。 */
export async function reviewVocabCard(input: {
    card: VocabCardState;
    rating: ReviewRating;
    desiredRetention: number;
    now: Date;
}): Promise<{ card: VocabCardState; log: VocabReviewLogState }> {
    const scheduler = getScheduler(input.desiredRetention);
    const previous = input.card;
    const result = scheduler.next(toFsrsCard(previous), input.now, RATING_MAP[input.rating]);
    const next = fromFsrsCard(result.card);
    const elapsedDays = previous.lastReviewedAt
        ? Math.max(0, Math.floor((input.now.getTime() - previous.lastReviewedAt.getTime()) / DAY_MS))
        : 0;

    return {
        card: {
            ...next,
            elapsedDays,
            scheduledDays: Math.round(next.scheduledDays),
        },
        log: {
            rating: input.rating,
            previousDueAt: previous.due,
            nextDueAt: result.card.due,
            intervalDays: Math.round(result.card.scheduled_days),
            stability: result.card.stability,
            difficulty: result.card.difficulty,
            elapsedDays,
            scheduledDays: Math.round(result.card.scheduled_days),
            state: stateToStatus(result.card.state),
        },
    };
}
