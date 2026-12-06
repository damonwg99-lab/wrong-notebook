/**
 * 安装包启动器单元测试
 * 覆盖命令行参数解析、SQLite 地址转换和会话密钥生成
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const launcher = require('../../../packaging/runtime/launcher.js') as {
    parseArgs: (argv: string[]) => { port?: string; host?: string; dataDir?: string };
    assertNodeVersion: () => void;
    sqliteUrl: (file: string) => string;
    ensureSecret: (dataDir: string) => string;
    startupHint: (host: string, port: string) => string;
};

describe('package launcher', () => {
    it('解析长短参数和等号写法', () => {
        expect(launcher.parseArgs(['--port', '8080', '-H', '127.0.0.1', '--data-dir=/srv/data'])).toEqual({
            port: '8080',
            host: '127.0.0.1',
            dataDir: '/srv/data',
        });
        expect(launcher.parseArgs(['-p=3001', '-d', 'data'])).toEqual({ port: '3001', dataDir: 'data' });
    });

    it('参数值中的等号不被截断', () => {
        expect(launcher.parseArgs(['--data-dir=/tmp/a=b/data'])).toEqual({ dataDir: '/tmp/a=b/data' });
    });

    it('未知参数、缺值与非法端口给出明确错误', () => {
        expect(() => launcher.parseArgs(['--verbose'])).toThrow('未知参数：--verbose');
        expect(() => launcher.parseArgs(['start'])).toThrow('未知参数：start');
        expect(() => launcher.parseArgs(['--port'])).toThrow('缺少参数值');
        expect(() => launcher.parseArgs(['--port', '0'])).toThrow('1-65535');
        expect(() => launcher.parseArgs(['--port', '70000'])).toThrow('1-65535');
        expect(() => launcher.parseArgs(['-p=abc'])).toThrow('1-65535');
    });

    it('当前 Node 满足安装包要求', () => {
        expect(() => launcher.assertNodeVersion()).not.toThrow();
    });

    it('启动提示只说明正在监听，不宣称服务已就绪', () => {
        expect(launcher.startupHint('0.0.0.0', '3000')).toBe('[wrong-notebook] 正在启动服务，监听地址：http://127.0.0.1:3000');
        expect(launcher.startupHint('::', '8080')).toContain('127.0.0.1:8080');
        expect(launcher.startupHint('localhost', '3000')).toContain('localhost:3000');
        expect(launcher.startupHint('0.0.0.0', '3000')).not.toContain('访问地址');
    });

    it('SQLite 地址使用正斜杠', () => {
        const file = ['data', 'wrong-notebook.db'].join(path.sep);
        expect(launcher.sqliteUrl(file)).toBe('file:data/wrong-notebook.db');
    });

    it('会话密钥首次生成后保持不变，空文件会被重新生成', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-secret-'));
        try {
            const first = launcher.ensureSecret(dir);
            expect(first).toMatch(/^[A-Za-z0-9+/]{43}=$/);
            expect(launcher.ensureSecret(dir)).toBe(first);

            fs.writeFileSync(path.join(dir, '.nextauth_secret'), '');
            const regenerated = launcher.ensureSecret(dir);
            expect(regenerated).not.toBe('');
            expect(fs.readFileSync(path.join(dir, '.nextauth_secret'), 'utf8')).toBe(regenerated);
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
});
