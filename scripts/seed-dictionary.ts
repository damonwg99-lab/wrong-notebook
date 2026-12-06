/**
 * 导入 ECDICT 核心/全量词典。
 *
 * 源码运行：
 *   npm run seed:dictionary
 *   npm run seed:dictionary -- --full --file ./data/ecdict-full.ndjson.gz
 *
 * Docker / 安装包运行：
 *   node dist-scripts/scripts/seed-dictionary.js --if-empty
 */
import { PrismaClient } from '@prisma/client';
import { seedDictionary } from '../src/lib/vocab/dictionary-seed';
import { createLogger } from '../src/lib/logger';

const logger = createLogger('seed-dictionary');

interface Args {
    mode: 'core' | 'full';
    file: string;
    force: boolean;
    ifEmpty: boolean;
    ifNoFull: boolean;
    batchSize: number;
}

function parseArgs(argv: string[]): Args {
    const args: Args = {
        mode: 'core',
        file: 'prisma/seed-data/ecdict-core.ndjson.gz',
        force: false,
        ifEmpty: false,
        ifNoFull: false,
        batchSize: 500,
    };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === '--core') args.mode = 'core';
        else if (arg === '--full') {
            args.mode = 'full';
            if (args.file === 'prisma/seed-data/ecdict-core.ndjson.gz') args.file = 'data/ecdict-full.ndjson.gz';
        } else if (arg === '--file') args.file = argv[++index] ?? args.file;
        else if (arg === '--force') args.force = true;
        else if (arg === '--if-empty') args.ifEmpty = true;
        else if (arg === '--if-no-full') args.ifNoFull = true;
        else if (arg === '--batch-size') args.batchSize = Number.parseInt(argv[++index] ?? '', 10);
        else if (arg === '--help' || arg === '-h') {
            console.log('用法: seed-dictionary [--core|--full] [--file FILE] [--force] [--if-empty] [--if-no-full] [--batch-size N]');
            process.exit(0);
        } else {
            throw new Error(`未知参数: ${arg}`);
        }
    }
    if (!Number.isFinite(args.batchSize) || args.batchSize < 1) throw new Error('--batch-size 必须是正整数');
    return args;
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const prisma = new PrismaClient();
    try {
        const result = await seedDictionary(prisma, args);
        logger.info({ ...args, ...result }, 'Dictionary seed finished');
        if (result.skipped) return;
        // 大表导入后回收空间并更新统计；失败不影响导入结果。
        try {
            await prisma.$executeRawUnsafe('VACUUM');
            await prisma.$executeRawUnsafe('ANALYZE');
        } catch (error) {
            logger.warn({ error }, 'Dictionary vacuum/analyze failed');
        }
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((error) => {
    logger.error({ error }, 'Dictionary seed failed');
    process.exitCode = 1;
});
