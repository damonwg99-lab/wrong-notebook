import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const ARTIFACT = 'prisma/seed-data/ecdict-core.ndjson.gz';
const MANIFEST = 'prisma/seed-data/ecdict-core.manifest.json';

interface EntryLine {
    type: 'entry';
    word: string;
    lemma: string;
    phonetic: string | null;
    translation: string;
    pos: string | null;
    tags: string | null;
    bnc: number | null;
    frq: number | null;
    exchange: string | null;
    isCore: boolean;
}
interface FormLine {
    type: 'form';
    form: string;
    lemma: string;
    isCore: boolean;
}

function readLines(): Array<EntryLine | FormLine> {
    const text = gunzipSync(readFileSync(ARTIFACT)).toString('utf8');
    return text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as EntryLine | FormLine);
}

describe('ECDICT 核心词典产物', () => {
    const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as {
        entries: number;
        forms: number;
        totalLines: number;
        coreMaxFrq: number;
        coreTags: string[];
    };
    const lines = readLines();
    const entries = lines.filter((line): line is EntryLine => line.type === 'entry');
    const forms = lines.filter((line): line is FormLine => line.type === 'form');
    const entryByWord = new Map(entries.map((entry) => [entry.word, entry]));

    it('manifest 计数与文件行数一致', () => {
        expect(entries).toHaveLength(manifest.entries);
        expect(forms).toHaveLength(manifest.forms);
        expect(lines).toHaveLength(manifest.totalLines);
        expect(manifest.entries).toBeGreaterThanOrEqual(25000);
        expect(manifest.entries).toBeLessThanOrEqual(35000);
        expect(manifest.forms).toBeGreaterThan(20000);
    });

    it('entry 字段完整且核心标记正确', () => {
        for (const entry of entries.slice(0, 500)) {
            expect(entry.word).toMatch(/^[a-z][a-z' -]*$/);
            expect(entry.translation.length).toBeGreaterThan(0);
            expect(entry.lemma.length).toBeGreaterThan(0);
            expect(entry.isCore).toBe(true);
            expect(entry.bnc === null || Number.isInteger(entry.bnc)).toBe(true);
            expect(entry.frq === null || Number.isInteger(entry.frq)).toBe(true);
        }
    });

    it('没有重复的 word 或 form', () => {
        expect(new Set(entries.map((entry) => entry.word)).size).toBe(entries.length);
        expect(new Set(forms.map((form) => form.form)).size).toBe(forms.length);
    });

    it('词形能映射到核心词条', () => {
        for (const form of forms) {
            if (!entryByWord.has(form.lemma)) {
                throw new Error(`form ${form.form} 的 lemma ${form.lemma} 不在核心词条中`);
            }
        }
        expect(entryByWord.get('run')?.lemma).toBe('run');
        expect(forms.find((form) => form.form === 'running')?.lemma).toBe('run');
        expect(forms.find((form) => form.form === 'ran')?.lemma).toBe('run');
    });

    it('包含考纲标签与高频词', () => {
        const tagged = entries.filter((entry) => entry.tags?.includes('zk') || entry.tags?.includes('gk') || entry.tags?.includes('cet4'));
        expect(tagged.length).toBeGreaterThan(1000);
        expect(entries.some((entry) => entry.frq !== null && entry.frq > 0 && entry.frq <= manifest.coreMaxFrq)).toBe(true);
    });
});
