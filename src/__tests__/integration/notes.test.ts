// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ database: undefined as PrismaClient | undefined }));
vi.mock('@/lib/prisma', () => ({ get prisma() { return mocks.database; } }));

import { NoteNotFoundError, NoteValidationError } from '@/lib/notes/errors';
import { deleteNoteImage, getNoteImage } from '@/lib/notes/images';
import {
    createNote,
    deleteNote,
    getNote,
    getNoteStats,
    listNotes,
    updateNote,
} from '@/lib/notes/service';

let database: PrismaClient;
let directory: string;

beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wrong-notebook-notes-'));
    const url = `file:${join(directory, 'test.db')}`;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
    });
    database = new PrismaClient({ datasources: { db: { url } } });
    mocks.database = database;
}, 120000);

beforeEach(async () => {
    await database.noteImage.deleteMany();
    await database.note.deleteMany();
    await database.errorItem.deleteMany();
    await database.knowledgeTag.deleteMany();
    await database.subject.deleteMany();
    await database.user.deleteMany();
});

afterAll(async () => {
    await database?.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
});

async function seedUsers() {
    await database.user.createMany({
        data: [
            { id: 'child', email: 'child@example.com', password: 'x', name: '老大', educationStage: 'primary' },
            { id: 'parent', email: 'parent@example.com', password: 'x', name: '妈妈', role: 'admin', educationStage: 'junior_high' },
            { id: 'other', email: 'other@example.com', password: 'x', name: '其他', educationStage: 'primary' },
        ],
    });
}

describe('笔记 service', () => {
    it('创建笔记时填空模板与默认标题，并记录来源/标签', async () => {
        await seedUsers();
        const subject = await database.subject.create({ data: { id: 'subject-math', name: '数学', userId: 'child', subjectKey: 'math', stage: 'primary' } });
        const tag = await database.knowledgeTag.create({ data: { id: 'tag-system', name: '分数', subject: 'math', isSystem: true } });
        const item = await database.errorItem.create({ data: { id: 'item-1', userId: 'child', originalImageUrl: 'img', questionText: '计算 1/2 + 1/3' } });
        const note = await createNote('child', 'child', {
            kind: 'classroom',
            subjectId: subject.id,
            sourceDate: new Date('2026-12-01'),
            sourceErrorItemId: item.id,
            sourceLabel: '人教版三上 第8单元',
            tagIds: [tag.id],
        });
        expect(note).toMatchObject({
            kind: 'classroom',
            subjectKey: 'math',
            createdByUserId: 'child',
            createdByName: '老大',
            sourceType: 'classroom',
            sourceLabel: '人教版三上 第8单元',
            sourceErrorItemId: 'item-1',
        });
        expect(note.content).toContain('## 重点');
        expect(note.title).toContain('数学');
        expect(note.tags).toEqual([{ id: tag.id, name: '分数' }]);
        expect(note.images).toEqual([]);
    });

    it('错题复盘标题使用原题，资料归档保留空模板', async () => {
        await seedUsers();
        const item = await database.errorItem.create({ data: { id: 'item-2', userId: 'child', originalImageUrl: 'img', questionText: '一元二次方程' } });
        const mistake = await createNote('child', 'child', { kind: 'mistake', sourceErrorItemId: item.id });
        expect(mistake.title).toBe('一元二次方程');
        expect(mistake.content).toContain('## 错因');
        const handout = await createNote('child', 'child', { kind: 'handout' });
        expect(handout.content).toBe('');
        expect(handout.sourceType).toBe('handout');
    });

    it('列表支持类型/来源/学科/标签/记录人/日期筛选与搜索', async () => {
        await seedUsers();
        await database.subject.create({ data: { id: 'subject-math', name: '数学', userId: 'child', subjectKey: 'math' } });
        const tag = await database.knowledgeTag.create({ data: { id: 'tag-1', name: '分数', subject: 'math', isSystem: true } });
        const first = await createNote('child', 'child', {
            kind: 'summary', title: '分数总结', content: '分数的概念', subjectKey: 'math', tagIds: [tag.id], noteDate: new Date('2026-12-01'),
        });
        const second = await createNote('child', 'parent', {
            kind: 'reading', title: '阅读摘抄', content: 'The Happy Prince', sourceLabel: '《The Happy Prince》', noteDate: new Date('2026-12-02'),
        });
        const all = await listNotes('child', { page: 1, pageSize: 20 });
        expect(all.total).toBe(2);
        expect(all.items[0].id).toBe(second.id);
        expect(all.items[0].createdByName).toBe('妈妈');
        expect(await listNotes('child', { kind: 'summary', page: 1, pageSize: 20 })).toMatchObject({ total: 1 });
        expect(await listNotes('child', { sourceType: 'classroom', page: 1, pageSize: 20 })).toMatchObject({ total: 0 });
        expect(await listNotes('child', { subjectKey: 'math', page: 1, pageSize: 20 })).toMatchObject({ total: 1 });
        expect(await listNotes('child', { tagId: tag.id, page: 1, pageSize: 20 })).toMatchObject({ total: 1 });
        expect(await listNotes('child', { createdByUserId: 'parent', page: 1, pageSize: 20 })).toMatchObject({ total: 1 });
        expect(await listNotes('child', { q: 'Happy', page: 1, pageSize: 20 })).toMatchObject({ total: 1 });
        expect(await listNotes('child', { from: new Date('2026-12-02'), page: 1, pageSize: 20 })).toMatchObject({ total: 1 });
        expect(first.id).not.toBe(second.id);
    });

    it('跨用户不可读写，学科/错题来源必须属于当前用户', async () => {
        await seedUsers();
        const note = await createNote('child', 'child', { kind: 'other', title: '私密' });
        await expect(getNote('other', note.id)).rejects.toBeInstanceOf(NoteNotFoundError);
        await expect(updateNote('other', note.id, { title: 'x' })).rejects.toBeInstanceOf(NoteNotFoundError);
        await expect(deleteNote('other', note.id)).rejects.toBeInstanceOf(NoteNotFoundError);

        await database.subject.create({ data: { id: 'subject-other', name: '数学', userId: 'other', subjectKey: 'math' } });
        await expect(createNote('child', 'child', { kind: 'other', subjectId: 'subject-other' })).rejects.toBeInstanceOf(NoteValidationError);
        await database.errorItem.create({ data: { id: 'item-other', userId: 'other', originalImageUrl: 'img' } });
        await expect(createNote('child', 'child', { kind: 'mistake', sourceErrorItemId: 'item-other' })).rejects.toBeInstanceOf(NoteValidationError);
    });

    it('更新与删除笔记，统计按类型与本月新增', async () => {
        await seedUsers();
        const note = await createNote('child', 'child', { kind: 'classroom', title: '课堂' });
        const updated = await updateNote('child', note.id, { title: '课堂 2', content: '新内容', sourceLabel: '第 3 章' });
        expect(updated).toMatchObject({ title: '课堂 2', content: '新内容', sourceLabel: '第 3 章' });
        const stats = await getNoteStats('child');
        expect(stats).toMatchObject({ total: 1, addedThisMonth: 1 });
        expect(stats.byKind).toEqual([{ kind: 'classroom', count: 1 }]);
        await deleteNote('child', note.id);
        expect(await database.note.count()).toBe(0);
    });

    it('新建笔记时保存图片并重写正文临时 token，读取校验归属', async () => {
        await seedUsers();
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const note = await createNote('child', 'child', {
            kind: 'classroom',
            content: '看图 ![x](note-image-temp:k1)',
            images: [{ clientKey: 'k1', dataUrl: png, inline: true, order: 0 }],
        });
        expect(note.images).toHaveLength(1);
        expect(note.content).toContain(`note-image:${note.images[0].id}`);
        expect(note.content).not.toContain('note-image-temp:k1');
        const image = await getNoteImage('child', note.images[0].id);
        expect(image?.buffer.byteLength).toBeGreaterThan(0);
        expect(await getNoteImage('other', note.images[0].id)).toBeNull();
        await expect(deleteNoteImage('other', note.images[0].id)).rejects.toBeInstanceOf(NoteNotFoundError);
        await deleteNoteImage('child', note.images[0].id);
        expect(await database.noteImage.count()).toBe(0);
    });

    it('图片数量/大小/类型受限', async () => {
        await seedUsers();
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        await expect(createNote('child', 'child', {
            kind: 'handout',
            images: Array.from({ length: 10 }, (_, index) => ({ clientKey: `k${index}`, dataUrl: png, inline: false, order: index })),
        })).rejects.toBeInstanceOf(NoteValidationError);
        await expect(createNote('child', 'child', {
            kind: 'handout',
            images: [{ clientKey: 'pdf', dataUrl: 'data:application/pdf;base64,Zm9v', inline: false, order: 0 }],
        })).rejects.toBeInstanceOf(NoteValidationError);
    });
});
