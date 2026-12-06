import { describe, expect, it } from 'vitest';
import { normalizeSurface, stripSuffixCandidates } from '@/lib/vocab/lemma';

describe('词形归一化', () => {
    it('处理大小写、撇号、所有格与标点', () => {
        expect(normalizeSurface('  Running. ')).toBe('running');
        expect(normalizeSurface('Student’s')).toBe('student');
        expect(normalizeSurface('“well-known”')).toBe('well-known');
        expect(normalizeSurface('...')).toBe('');
    });

    it('后缀兜底覆盖常见屈折变化', () => {
        expect(stripSuffixCandidates('running')).toEqual(expect.arrayContaining(['runn', 'run']));
        expect(stripSuffixCandidates('studies')).toContain('study');
        expect(stripSuffixCandidates('studied')).toContain('study');
        expect(stripSuffixCandidates('boxes')).toContain('box');
        expect(stripSuffixCandidates('making')).toContain('make');
        expect(stripSuffixCandidates('bigger')).toContain('big');
        expect(stripSuffixCandidates('quickly')).toContain('quick');
    });

    it('不会返回原词或过短候选', () => {
        expect(stripSuffixCandidates('is')).not.toContain('is');
        expect(stripSuffixCandidates('as')).toEqual([]);
    });
});
