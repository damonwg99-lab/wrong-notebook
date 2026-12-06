import { describe, expect, it } from 'vitest';
import { createVocabCard, reviewVocabCard, toVocabCardState } from '@/lib/vocab/scheduler';

const NOW = new Date('2026-12-06T00:00:00.000Z');

describe('生词 FSRS 调度', () => {
    it('新卡为 new 状态且 due 为当前时间', () => {
        const card = createVocabCard(NOW);
        expect(card.state).toBe('new');
        expect(card.due.toISOString()).toBe(NOW.toISOString());
        expect(card.reps).toBe(0);
        expect(card.lapses).toBe(0);
    });

    it('四档评分都会使下次到期时间晚于当前，并进入 review', async () => {
        const base = createVocabCard(NOW);
        const ratings = ['again', 'hard', 'good', 'easy'] as const;
        const dues: number[] = [];
        for (const rating of ratings) {
            const result = await reviewVocabCard({ card: base, rating, desiredRetention: 0.9, now: NOW });
            expect(result.card.due.getTime()).toBeGreaterThan(NOW.getTime());
            expect(result.card.state).toBe('review');
            expect(result.card.reps).toBe(1);
            expect(result.log.rating).toBe(rating);
            dues.push(result.card.due.getTime());
        }
        expect(dues[2]).toBeGreaterThanOrEqual(dues[1]);
        expect(dues[3]).toBeGreaterThan(dues[2]);
    });

    it('已复习过的卡评 again 会增加 lapses', async () => {
        let card = createVocabCard(NOW);
        const first = await reviewVocabCard({ card, rating: 'good', desiredRetention: 0.9, now: NOW });
        card = first.card;
        const later = new Date(NOW.getTime() + 10 * 24 * 60 * 60 * 1000);
        const again = await reviewVocabCard({ card, rating: 'again', desiredRetention: 0.9, now: later });
        expect(again.card.lapses).toBe(1);
        expect(again.card.stability).toBeLessThan(card.stability);
    });

    it('不修改传入的卡', async () => {
        const card = createVocabCard(NOW);
        const snapshot = { ...card };
        await reviewVocabCard({ card, rating: 'good', desiredRetention: 0.9, now: NOW });
        expect(card).toEqual(snapshot);
    });

    it('toVocabCardState 映射数据库字段与状态', () => {
        const card = toVocabCardState({
            dueAt: NOW,
            stability: 2,
            difficulty: 3,
            elapsedDays: 1,
            scheduledDays: 2,
            reps: 1,
            lapses: 0,
            lastReviewedAt: NOW,
            status: 'new',
        });
        expect(card).toMatchObject({
            due: NOW,
            stability: 2,
            difficulty: 3,
            elapsedDays: 1,
            scheduledDays: 2,
            reps: 1,
            lapses: 0,
            lastReviewedAt: NOW,
            state: 'new',
        });
    });
});
