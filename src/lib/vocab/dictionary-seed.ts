/**
 * 词典导入实现（脚本与测试共用）。
 *
 * 注意：本文件会被 `tsc` 单独编译进 dist-scripts，并被 Node 直接运行。
 * - 不要加 `import "server-only"`，否则脚本运行时会抛错；
 * - 只用相对路径导入，不要使用 `@/` 别名；
 * - PrismaClient 用 type-only 导入，由脚本创建实例后传入。
 */
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import type { PrismaClient } from '@prisma/client';

export interface SeedDictionaryOptions {
    mode: 'core' | 'full';
    file: string;
    force?: boolean;
    ifEmpty?: boolean;
    ifNoFull?: boolean;
    batchSize?: number;
}

export interface SeedDictionaryResult {
    entries: number;
    forms: number;
    updatedEntries: number;
    updatedForms: number;
    skipped: boolean;
    skippedLines: number;
}

interface EntryData {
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

interface FormData {
    form: string;
    lemma: string;
    isCore: boolean;
}

type Line = ({ type: 'entry' } & EntryData) | ({ type: 'form' } & FormData);

function parseLine(line: string): Line | null {
    const trimmed = line.trim();
    if (!trimmed) return null;
    let value: unknown;
    try {
        value = JSON.parse(trimmed);
    } catch {
        return null;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const row = value as Record<string, unknown>;
    if (row.type === 'entry') {
        if (typeof row.word !== 'string' || typeof row.lemma !== 'string' || typeof row.translation !== 'string') return null;
        return {
            type: 'entry',
            word: row.word,
            lemma: row.lemma,
            phonetic: typeof row.phonetic === 'string' ? row.phonetic : null,
            translation: row.translation,
            pos: typeof row.pos === 'string' ? row.pos : null,
            tags: typeof row.tags === 'string' ? row.tags : null,
            bnc: typeof row.bnc === 'number' ? row.bnc : null,
            frq: typeof row.frq === 'number' ? row.frq : null,
            exchange: typeof row.exchange === 'string' ? row.exchange : null,
            isCore: row.isCore === true,
        };
    }
    if (row.type === 'form') {
        if (typeof row.form !== 'string' || typeof row.lemma !== 'string') return null;
        return { type: 'form', form: row.form, lemma: row.lemma, isCore: row.isCore === true };
    }
    return null;
}

async function insertInBatches<T>(
    rows: T[],
    batchSize: number,
    insert: (batch: T[]) => Promise<unknown>,
): Promise<void> {
    for (let index = 0; index < rows.length; index += batchSize) {
        await insert(rows.slice(index, index + batchSize));
    }
}

function toEntryData(line: Extract<Line, { type: 'entry' }>): EntryData {
    return {
        word: line.word,
        lemma: line.lemma,
        phonetic: line.phonetic,
        translation: line.translation,
        pos: line.pos,
        tags: line.tags,
        bnc: line.bnc,
        frq: line.frq,
        exchange: line.exchange,
        isCore: line.isCore,
    };
}

function toFormData(line: Extract<Line, { type: 'form' }>): FormData {
    return { form: line.form, lemma: line.lemma, isCore: line.isCore };
}

export async function seedDictionary(
    prisma: PrismaClient,
    options: SeedDictionaryOptions,
): Promise<SeedDictionaryResult> {
    const { mode, file, force = false, ifEmpty = false, ifNoFull = false, batchSize = 500 } = options;
    if (!existsSync(file)) throw new Error(`词典文件不存在: ${file}`);
    if (batchSize < 1) throw new Error('batchSize 必须大于 0');

    if (ifEmpty && await prisma.dictionaryEntry.count() > 0) {
        return { entries: 0, forms: 0, updatedEntries: 0, updatedForms: 0, skipped: true, skippedLines: 0 };
    }
    if (ifNoFull && await prisma.dictionaryEntry.count({ where: { isCore: false } }) > 0) {
        return { entries: 0, forms: 0, updatedEntries: 0, updatedForms: 0, skipped: true, skippedLines: 0 };
    }

    if (force) {
        if (mode === 'core') {
            await prisma.dictionaryForm.deleteMany();
            await prisma.dictionaryEntry.deleteMany();
        } else {
            await prisma.dictionaryForm.deleteMany({ where: { isCore: false } });
            await prisma.dictionaryEntry.deleteMany({ where: { isCore: false } });
        }
    }

    const existingEntries = new Map(
        (await prisma.dictionaryEntry.findMany({ select: { word: true, isCore: true } }))
            .map((entry) => [entry.word, entry.isCore]),
    );
    const existingForms = new Map(
        (await prisma.dictionaryForm.findMany({ select: { form: true, isCore: true } }))
            .map((entry) => [entry.form, entry.isCore]),
    );

    const newEntries: EntryData[] = [];
    const updatesEntries: EntryData[] = [];
    const newForms: FormData[] = [];
    const updatesForms: FormData[] = [];
    const seenEntries = new Set<string>();
    const seenForms = new Set<string>();
    let skipped = 0;

    const reader = createInterface({
        input: createReadStream(file).pipe(createGunzip()),
        crlfDelay: Infinity,
    });
    for await (const raw of reader) {
        const line = parseLine(raw);
        if (!line) {
            if (raw.trim()) skipped += 1;
            continue;
        }
        if (line.type === 'entry') {
            if (mode === 'core' && !line.isCore) {
                skipped += 1;
                continue;
            }
            if (seenEntries.has(line.word)) continue;
            seenEntries.add(line.word);
            const existing = existingEntries.get(line.word);
            if (existing !== undefined) {
                if (mode === 'core' && !existing && line.isCore) {
                    updatesEntries.push(toEntryData(line));
                } else {
                    skipped += 1;
                }
                continue;
            }
            newEntries.push(toEntryData(line));
        } else {
            if (mode === 'core' && !line.isCore) {
                skipped += 1;
                continue;
            }
            if (seenForms.has(line.form)) continue;
            seenForms.add(line.form);
            const existing = existingForms.get(line.form);
            if (existing !== undefined) {
                if (mode === 'core' && !existing && line.isCore) {
                    updatesForms.push(toFormData(line));
                } else {
                    skipped += 1;
                }
                continue;
            }
            newForms.push(toFormData(line));
        }
    }

    await insertInBatches(newEntries, batchSize, (batch) => prisma.dictionaryEntry.createMany({ data: batch }));
    await insertInBatches(newForms, batchSize, (batch) => prisma.dictionaryForm.createMany({ data: batch }));
    for (const entry of updatesEntries) {
        await prisma.dictionaryEntry.update({ where: { word: entry.word }, data: entry });
    }
    for (const form of updatesForms) {
        await prisma.dictionaryForm.update({ where: { form: form.form }, data: form });
    }

    return {
        entries: newEntries.length,
        forms: newForms.length,
        updatedEntries: updatesEntries.length,
        updatedForms: updatesForms.length,
        skipped: false,
        skippedLines: skipped,
    };
}
