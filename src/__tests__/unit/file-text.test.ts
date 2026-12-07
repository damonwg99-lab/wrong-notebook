// @vitest-environment node
import { expect, it } from 'vitest';
import { extractFileText, FileTextError } from '@/lib/import/file-text';

it('txt 直接返回正文', async () => {
    expect(await extractFileText(new File(['hello world'], 'a.txt', { type: 'text/plain' }))).toBe('hello world');
});

it('md 直接返回正文', async () => {
    expect(await extractFileText(new File(['# 标题\n正文'], 'a.md', { type: 'text/markdown' }))).toBe('# 标题\n正文');
});

it('空文件返回空字符串', async () => {
    expect(await extractFileText(new File(['   '], 'a.txt', { type: 'text/plain' }))).toBe('');
});

it('旧版 .doc 提示不支持', async () => {
    await expect(extractFileText(new File(['x'], 'a.doc'))).rejects.toBeInstanceOf(FileTextError);
    await expect(extractFileText(new File(['x'], 'a.doc'))).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TEXT' });
});
