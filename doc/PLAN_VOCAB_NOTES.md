# 生词与轻笔记模块：最终二次开发方案

> 项目：`wrong-notebook`（小马错题本，MIT）
> 仓库：`D:\Work\Study\AI\PROJECTS\wrong-notebook`
> 版本：最终版 v1.0（2026-12-06）
> 状态：设计已确认，待开发
>
> 本文替代此前的初稿 `doc/PLAN_VOCAB_NOTES.md`。所有实现以本文为准。

---

## 0. 一页结论

在现有错题本主链路上，补齐两个模块：

1. **英语生词**：从英语错题/阅读中提取生词，本地词典查义，FSRS 排期复习，支持打印默写纸。
2. **轻笔记**：六类笔记（课堂/总结/错题复盘/阅读/资料/其他），图片 + OCR + Markdown + LaTeX，按学科、知识点、来源、记录人组织。

核心原则：

- **一套账号、一套备份、一个入口**，不引入第二套服务。
- **生词提取不调用大模型**：本地 ECDICT + 分词 + 词形还原；只有“语境解释”按需调 AI。
- **笔记不做富文本块编辑器**：Markdown + 图片 + 公式，够用、好维护。
- **错题复习保持现有 1/2/4/7/15/30 天**；FSRS 只用于生词。
- **多孩子靠 `userId` 隔离**，家长用管理员 view-as 进入孩子账号操作。

### 最终决策

| 项 | 定稿 |
|---|---|
| 词典 | 核心 3 万默认 + 可选全量 70 万；`isCore` 区分提取池/查词池 |
| 底部导航 | 首页 / 错题本 / 生词 / 笔记 / 更多 |
| 笔记类型 | 课堂笔记、知识点总结、错题复盘、阅读摘抄、资料归档、其他 |
| 公式 | Markdown + LaTeX，工具栏插入 + 实时预览 |
| 来源 | 类型 + 日期 + 教材/章节 + 关联错题 + 自由备注 |
| 笔记复习 | 不进入 FSRS，只归档、搜索、打印 |
| 记录人 | 家长和孩子各自独立账号；家长 view-as 进入孩子账号记录 |
| 图片 | 附件画廊 + 正文内嵌 |
| 完整词典导入 | 第一版命令行/环境变量，管理端按钮后置 |
| 模板 | 六类都预填，可删改 |
| 保存 | 显式保存 + 离开提醒 |
| 打印 | 第一版只打印单条笔记 |
| 桌面导航 | 主项 + “学习”下拉 |
| 化学公式 | 支持 `\ce{}`，加 KaTeX mhchem |
| 兄弟姐妹 | 不共享，账号隔离 |
| 资料归档 | 第一版只支持图片，不支持 PDF |

### 不做的三件事

- 不做富文本块编辑器、双向链接、知识图谱。
- 不做第二套独立笔记服务（不并排部署 SiYuan/Memos）。
- 不做笔记 FSRS 复习、PDF/音频附件、兄弟姐妹共享。

---

## 1. 目标与边界

### 1.1 用户目标

- 减少孩子手写整理：错题、笔记、知识点、英语单词尽量拍照/一键入库。
- 所有内容按学科组织；小学语数英科，初中语数英物化生史地道法。
- 两个孩子数据隔离，家长可切换查看。
- 错题能打印；生词能背诵；笔记能搜索、打印。
- 本地 Docker 部署，数据自控。

### 1.2 成功标准

- 一道英语阅读错题，从“提取生词”到“当天复习”不超过 3 分钟。
- 一张课堂笔记照片，从拍照到可搜索不超过 30 秒。
- 每天生词复习 10–15 分钟，能看到“今天做什么”。
- 错题、生词、笔记都能按学科/知识点/来源找到。
- 备份导出后能在另一台机器完整恢复。

### 1.3 边界

- 生词只做英语；语文/其他学科的生词后续扩展。
- 笔记只支持图片，不支持 PDF/音频/视频。
- 笔记不进入 FSRS；需要复习的内容转成生词或后续“复习卡”。
- 不做 siblings 共享；家长需要复制时手动导出/导入。

---

## 2. 现状与复用

### 2.1 技术栈

- Next.js 16 App Router + React 19 + TypeScript + Tailwind 4 + Radix/shadcn。
- Prisma 5 + SQLite；迁移走 `npx prisma migrate dev --name <名称>`。
- NextAuth v4；API 路由统一 `withUser` / `withAdmin`（`src/lib/api-handler.ts`）。
- AI 统一 `getAIService({ userId, kind })`，业务方法集中在 `BaseAIProvider`，提示词在 `src/lib/ai/prompts/`。
- 测试：Vitest（unit/integration）、Playwright（e2e）。

### 2.2 可直接复用的能力

| 能力 | 现有位置 | 复用方式 |
|---|---|---|
| 登录/多用户/管理员 view-as | `src/lib/api-handler.ts`、`/admin` | 新表带 `userId`，路由 `withUser` |
| 学段/学科 | `src/lib/notebook-scope.ts` | `STAGE_SUBJECTS`、`SUBJECT_DISPLAY_NAMES` |
| 知识点标签 | `KnowledgeTag`、`src/app/api/tags/*` | 生词/笔记挂同一套标签 |
| 图片存储 | `src/lib/media/persist.ts` | `persistImageValue`、`resolveImageToDataUrl`、`toClientMediaUrl` |
| Markdown/公式渲染 | `src/components/markdown-renderer.tsx`、`src/lib/markdown-math.ts` | 笔记正文直接复用，补 mhchem 和图片解析 |
| 复习布局/键盘交互 | `src/app/review/*`、`src/components/review/*` | 生词复习页借鉴布局 |
| 打印样式 | `src/lib/print/*`、全局 `print:hidden` | 生词/笔记打印复用 |
| AI 额度/授权 | `src/lib/ai-quota.ts` | 新增 `vocab`、`note` kind |
| 备份扩展 | `src/lib/backup-extensions.ts` | 注册 `vocab`、`notes` 扩展 |
| 导航/文案 | `src/lib/app-navigation.ts`、`src/lib/i18n/*` | 重构主/次导航 |

### 2.3 现有复习逻辑

`src/lib/review-schedule.ts`：

```ts
export const REVIEW_INTERVALS = [1, 2, 4, 7, 15, 30] as const;
```

错题继续使用；生词使用 FSRS，不改错题逻辑。

### 2.4 fork 扩展点

`doc/FORK_EXTENSION_POINTS.md` 已提供：

- `BACKUP_EXTENSIONS`：备份扩展数据。
- `registerQuestionSaveHook`：错题入库钩子。
- `APP_SHELL_EXTENSION`：顶栏扩展。
- `TRANSLATION_OVERRIDES`：文案覆盖。

本方案使用 `BACKUP_EXTENSIONS`；导航直接改 `app-navigation.ts`（个人 fork，优先简单）。

---

## 3. 总体架构

```
拍照 / 上传 / 从英语错题提取
        │
        ├── 生词：英文文本 → 分词/词形还原 → ECDICT(isCore) 过滤排序
        │                         → 孩子勾选 → 入库
        │                         → ts-fsrs 排期 → 每日复习 → 打印默写纸
        │
        └── 笔记：图片 + OCR + Markdown/LaTeX + 学科 + 知识点 + 来源 + 记录人
                                  → 列表/搜索/详情/打印

存储：SQLite（Prisma）
  VocabBook / VocabWord / VocabReviewLog / KnownWord / DictionaryEntry
  Note / NoteImage
  KnowledgeTag 多对多关联
```

模块边界：

- 生词模块只依赖用户、学科、知识点、错题；不依赖笔记。
- 笔记模块只依赖用户、学科、知识点、错题；可选调用生词提取。
- 两者都不改错题核心表结构，只加反向关系。

---

## 4. 数据模型

### 4.1 关系概览

```
User 1─n VocabBook 1─n VocabWord 1─n VocabReviewLog
User 1─n KnownWord
VocabWord n─n KnowledgeTag
ErrorItem 1─n VocabWord (sourceErrorItemId, optional)

User 1─n Note (owner)
User 1─n Note (author, optional)
Note n─n KnowledgeTag
Note 1─n NoteImage
Note n─1 ErrorItem (sourceErrorItemId, optional)
Note n─1 Subject (subjectId, optional)
```

### 4.2 生词模型

```prisma
/// 生词本：每个孩子可有多本，默认一本「英语生词」
model VocabBook {
  id               String   @id @default(cuid())
  userId           String
  user             User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  name             String
  stage            String   @default("primary") // primary / junior_high / senior_high
  subjectKey       String   @default("english")
  gradeSemester    String?
  newPerDay        Int      @default(15)
  desiredRetention Float    @default(0.9)
  createdAt        DateTime @default(now())
  updatedAt        DateTime @updatedAt

  words VocabWord[]

  @@unique([userId, name])
  @@index([userId, createdAt])
}

/// 生词：FSRS 调度状态直接存在词上，复习时不再重算全部历史
model VocabWord {
  id            String    @id @default(cuid())
  bookId        String
  book          VocabBook @relation(fields: [bookId], references: [id], onDelete: Cascade)
  userId        String
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  lemma         String    // 归一化词形，如 run
  surface       String    // 原文出现形式，如 running
  phonetic      String?
  pos           String?   // 词性，如 v./n.
  meaningZh     String
  meaningEn     String?
  exampleEn     String?
  exampleZh     String?

  sourceErrorItemId String?
  sourceErrorItem   ErrorItem? @relation(fields: [sourceErrorItemId], references: [id], onDelete: SetNull)
  sourceText        String?    // 原句/出处片段，复习卡正面用

  tags          KnowledgeTag[]

  status        String    @default("new") // new | learning | review | mastered | suspended
  isLeech       Boolean   @default(false)
  encounterCount Int      @default(1)

  // ts-fsrs Card 的持久化
  dueAt          DateTime?
  stability      Float?
  difficulty     Float?
  elapsedDays    Int       @default(0)
  scheduledDays  Int       @default(0)
  reps           Int       @default(0)
  lapses         Int       @default(0)
  lastReviewedAt DateTime?
  masteredAt     DateTime?

  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  reviews VocabReviewLog[]

  @@unique([bookId, lemma])
  @@index([userId, dueAt])
  @@index([bookId, status])
  @@index([bookId, createdAt])
  @@index([sourceErrorItemId])
}

/// 复习日志：只增不改，便于统计、导出和以后换算法
model VocabReviewLog {
  id            String    @id @default(cuid())
  wordId        String
  word          VocabWord @relation(fields: [wordId], references: [id], onDelete: Cascade)
  userId        String
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  rating        String    // again | hard | good | easy
  reviewedAt    DateTime  @default(now())
  previousDueAt DateTime?
  nextDueAt     DateTime?
  intervalDays  Int?
  stability     Float?
  difficulty    Float?
  elapsedDays   Int?
  scheduledDays Int?
  state         String?

  @@index([wordId, reviewedAt])
  @@index([userId, reviewedAt])
}

/// 已认识词：采集时排除，不进入生词本，也不占统计
model KnownWord {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  lemma     String
  createdAt DateTime @default(now())

  @@unique([userId, lemma])
  @@index([userId])
}

/// 本地词典：ECDICT 裁剪版 + 可选全量，由 seed 脚本导入，只读
model DictionaryEntry {
  word        String  @id
  lemma       String
  phonetic    String?
  translation String
  pos         String?
  tags        String?  // 逗号分隔：zk,gk,cet4,cet6,...
  bnc         Int?
  frq         Int?
  exchange    String?
  isCore      Boolean @default(false)

  @@index([lemma])
  @@index([isCore, frq])
}
```

### 4.3 笔记模型

```prisma
model Note {
  id        String @id @default(cuid())

  // 归属账号（孩子）
  userId    String
  user      User   @relation("NoteOwner", fields: [userId], references: [id], onDelete: Cascade)

  // 实际记录人（孩子或家长）；view-as 时与 userId 不同
  createdByUserId String?
  createdBy       User?   @relation("NoteAuthor", fields: [createdByUserId], references: [id], onDelete: SetNull)

  // 学科
  subjectId     String?
  subject       Subject? @relation(fields: [subjectId], references: [id], onDelete: SetNull)
  stage         String   @default("primary")
  subjectKey    String?
  gradeSemester String?

  // 类型与来源
  kind        String  @default("classroom") // classroom | summary | mistake | reading | handout | other
  sourceType  String? // classroom | textbook | handout | exam | reading | mistake | other
  sourceLabel String?
  sourceDate  DateTime?
  sourceErrorItemId String?
  sourceErrorItem   ErrorItem? @relation(fields: [sourceErrorItemId], references: [id], onDelete: SetNull)

  // 内容
  title    String   @default("")
  content  String   @default("") // Markdown
  ocrText  String?                 // OCR 原文，只读
  noteDate DateTime @default(now())

  tags   KnowledgeTag[]
  images NoteImage[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([userId, noteDate])
  @@index([userId, subjectKey, noteDate])
  @@index([userId, kind, noteDate])
  @@index([userId, sourceType, noteDate])
  @@index([sourceErrorItemId])
}

model NoteImage {
  id       String @id @default(cuid())
  noteId   String
  note     Note   @relation(fields: [noteId], references: [id], onDelete: Cascade)
  ref      String // media:<sha> 或 data: URL
  mimeType String?
  width    Int?
  height   Int?
  order    Int    @default(0)
  inline   Boolean @default(false) // true：正文用 note-image:<id> 内嵌；false：附件画廊

  createdAt DateTime @default(now())

  @@index([noteId, order])
}
```

### 4.4 反向关系

```prisma
model User {
  // ... 现有字段
  vocabBooks    VocabBook[]
  vocabWords    VocabWord[]
  vocabReviews  VocabReviewLog[]
  knownWords    KnownWord[]
  notes         Note[] @relation("NoteOwner")
  authoredNotes Note[] @relation("NoteAuthor")
}

model ErrorItem {
  // ... 现有字段
  vocabWords VocabWord[]
  notes      Note[]
}

model Subject {
  // ... 现有字段
  notes Note[]
}

model KnowledgeTag {
  // ... 现有字段
  vocabWords VocabWord[]
  notes      Note[]
}
```

### 4.5 迁移与索引

```bash
npx prisma migrate dev --name add_vocab_and_notes
```

- SQLite 无 enum，全部 `String` + 应用层常量校验。
- 生词到期查询走 `@@index([userId, dueAt])`。
- 笔记搜索 v1 用 `contains`；数据量大再上 FTS5。
- 新表只增不改，兼容 `PRESERVE_EXISTING_DATA=true` 升级。
- `DictionaryEntry` 不进入用户备份。

### 4.6 状态机

**生词状态**

| 状态 | 含义 | 进入条件 | 离开条件 |
|---|---|---|---|
| `new` | 新词 | 入库 | 首次复习 |
| `learning` | 学习中 | FSRS Learning/Relearning | 进入 Review |
| `review` | 复习中 | FSRS Review | 达到掌握/暂停 |
| `mastered` | 已掌握 | `stability >= 30 && reps >= 3` 或手动 | 手动恢复 |
| `suspended` | 已暂停 | 手动 | 手动恢复 |

- `isLeech = true`：`lapses >= 4`，单独列出，不自动暂停。
- 新词队列：`status = 'new'`，按 `createdAt`，最多 `newPerDay`。
- 复习队列：`status != 'new' && status != 'suspended' && dueAt <= 今天结束`。
- 首次复习后 `status` 从 `new` 变为 `learning`/`review`。

**笔记状态**

笔记没有复杂状态机；`content`/`ocrText` 可空，`title` 自动生成。保存即发布。

---

## 5. 词典方案

### 5.1 核心 + 可选全量

| 层 | 内容 | 用途 | 默认 |
|---|---|---|---|
| 核心 `isCore=true` | 中考/高考/CET4/高频/小学词表，约 2–3 万 | 自动提取候选池 | 安装时导入 |
| 全量 `isCore=false` | ECDICT 其余词条，约 70 万 | 查生僻词 | 可选导入 |

- 查词接口查全表。
- 提取接口只查 `isCore = true`。
- 全量导入不覆盖核心词的 `isCore` 标记。

### 5.2 数据来源与裁剪

- 数据源：`skywind3000/ECDICT`（MIT）。
- 字段：`word, phonetic, translation, pos, tag, bnc, frq, exchange`。
- 核心筛选：
  - `tag` 含 `zk/gk/cet4`；
  - 或 `frq` 在常用范围内；
  - 或命中小学词表（构建时合并）。
- 词形：解析 `exchange` 的 `p/d/i/3/r/t/s`，生成 `lemma`；查不到的保留自身。
- 过滤：`word` 只保留英文单词/常见短语；去掉纯符号、超长短语、明显专有名词噪声。

### 5.3 文件格式

使用 NDJSON（每行一个 JSON），gzip 压缩，流式导入，避免 CSV 解析和内存峰值。

```
prisma/seed-data/ecdict-core.ndjson.gz     # 提交到仓库，约 5–10MB
data/ecdict-full.ndjson.gz                 # 可选，用户自行下载/生成，不提交
```

`scripts/build-ecdict-min.mjs`：

- 读取 ECDICT 原始 CSV/仓库数据；
- 输出核心 NDJSON；
- 可选输出全量 NDJSON。

`scripts/seed-dictionary.ts`：

- `--core`（默认）：读 `prisma/seed-data/ecdict-core.ndjson.gz`。
- `--full --file <path>`：读全量 NDJSON，`isCore=false`；已存在核心词不降级。
- `--force`：重新导入。
- 分批 `createMany`（每批 1000–5000），事务提交；结束后 `VACUUM` + `ANALYZE`。
- 失败可重试；不阻塞应用启动。

### 5.4 体积与性能预期

| 项 | 核心 3 万 | 全量 70 万 |
|---|---|---|
| SQLite 增量 | +10–20MB | +250–400MB |
| 首次导入 | 5–15 秒 | 1–10 分钟（NAS 可能更久） |
| 查词 | 毫秒级 | 毫秒级（索引后） |
| 提取 | 快 | 只用核心池，仍然快 |
| 安卓单机版 | 可行 | 不建议 |

- 全量只在显式命令/环境变量下执行。
- 不随每次容器启动执行。
- 用户备份不包含词典，备份文件不变大；整机/卷备份会变大。

### 5.5 导入方式

```bash
# 核心（默认）
npm run seed:dictionary

# 全量
npm run seed:dictionary -- --full --file ./data/ecdict-full.ndjson.gz

# 强制重导
npm run seed:dictionary -- --force
```

Docker：

```yaml
environment:
  - ECDICT_MODE=core # 或 full
```

- `full` 时 entrypoint 查找 `/app/data/ecdict-full.ndjson.gz`；缺失则记录 warning 并回退核心。
- 管理端“词典管理”页面后续再加，第一版不做。

### 5.6 打包同步

新增 seed 脚本必须同步（AGENTS.md 要求）：

- `package.json`：`seed:dictionary` 脚本。
- `Dockerfile`：编译 `scripts/seed-dictionary.ts` 到 `dist-scripts/`，复制 `prisma/seed-data/ecdict-core.ndjson.gz`。
- `docker-entrypoint.sh`：迁移后，词典为空则执行核心 seed；`ECDICT_MODE=full` 且有全量文件时执行全量。
- `packaging/runtime/launcher.js`：安装包首次启动同样执行。
- `scripts/package/build.mjs`：编译清单与打包校验包含脚本和核心词典。
- `README.md` / `README.en.md`：注明 ECDICT 来源与 MIT 许可。

---

## 6. 生词模块

### 6.1 用户流程

**入口 A：从英语错题提取（核心）**

1. 打开英语错题详情（`subjectKey === 'english'`）。
2. 点「提取生词」。
3. 服务端读取 `questionText` / `ocrText`，分词 + 词典过滤，返回候选词。
4. 孩子勾选 10–20 个，点「加入生词本」。
5. 当天「今日生词」出现；复习后进入 FSRS 排期。

**入口 B：拍阅读/试卷**

1. `/vocab` 页点「拍阅读」→ 上传图片。
2. 调 `recognizeText` 得到纯文本；失败可手输。
3. 后续同入口 A。

**入口 C：从阅读笔记提取**

1. 打开 `kind=reading` 的笔记。
2. 点「提取生词」。
3. 服务端读取 `content` / `ocrText`，后续同入口 A。

**入口 D：手动添加**

单词输入 + 查词；适合老师报听写、孩子自己遇到生词。

### 6.2 分词与候选

`src/lib/vocab/tokenize.ts`：

```ts
const TOKEN_RE = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;

export interface Token {
  surface: string;
  start: number;
  end: number;
}
```

`src/lib/vocab/lemma.ts`：

1. 精确查 `DictionaryEntry.word`。
2. 查 `lemma`。
3. 按 `exchange` 反查基础词。
4. 仍查不到则保留原形，标记 `unknown`。

`src/lib/vocab/candidates.ts`：

1. **排除**：长度 < 3、全大写缩写、纯数字、停用词、明显专有名词。
2. **年级过滤**：
   - 小学：`primary` 词表；没有则 `frq` 阈值。
   - 初中：排除 `tag` 含 `zk` 的词。
   - 高中：排除 `tag` 含 `gk` 的词。
3. **排除已知**：`KnownWord`、该生词本已有 `VocabWord`（按 `lemma`）。
4. **排序**：`aboveGrade` 优先 → 原文出现次数 → `frq`（常用优先）→ 字母序。
5. **截断**：最多 50 个候选；前端默认显示 15–20 个。

返回：

```ts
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
}
```

### 6.3 FSRS

依赖：`ts-fsrs`（MIT，TypeScript）。

`src/lib/vocab/scheduler.ts`：

```ts
import { createEmptyCard, fsrs, Rating, type Card } from 'ts-fsrs';

export const RATING_MAP = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
} as const;

export function newCard(now = new Date()): Card {
  return createEmptyCard(now);
}

export function nextCard(card: Card, rating: keyof typeof RATING_MAP, desiredRetention: number) {
  const scheduler = fsrs({ request_retention: desiredRetention });
  return scheduler.next(card, new Date(), RATING_MAP[rating]);
}
```

字段映射：

| Prisma | ts-fsrs Card |
|---|---|
| `dueAt` | `due` |
| `stability` | `stability` |
| `difficulty` | `difficulty` |
| `elapsedDays` | `elapsed_days` |
| `scheduledDays` | `scheduled_days` |
| `reps` | `reps` |
| `lapses` | `lapses` |
| `lastReviewedAt` | `last_review` |
| `status` | `state` 的应用层映射 |

规则：

- 新词：`dueAt = now`、`status = 'new'`。
- 复习：写 `VocabReviewLog`，更新 `VocabWord`。
- `mastered`：`stability >= 30 && reps >= 3`，或手动。
- `isLeech`：`lapses >= 4`。
- 目标记忆率：`VocabBook.desiredRetention`，默认 0.9。
- 新词上限：`VocabBook.newPerDay`，默认 15。
- 复习上限：第一版不硬限制，按到期取；后续可加 `reviewPerDay`。

### 6.4 API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/vocab/books` | 生词本列表 + 词数/到期数 |
| POST | `/api/vocab/books` | 新建，默认「英语生词」 |
| PATCH/DELETE | `/api/vocab/books/[id]` | 改名、改每日上限、删除 |
| GET | `/api/vocab/words` | 列表：`bookId/status/q/page/pageSize` |
| POST | `/api/vocab/words` | 手动添加（查词后保存） |
| PATCH/DELETE | `/api/vocab/words/[id]` | 编辑释义/例句、标记认识、暂停 |
| POST | `/api/vocab/words/bulk` | 批量保存候选词 |
| POST | `/api/vocab/extract` | 从 `errorItemId` / `noteId` / `text` 提取候选 |
| GET | `/api/vocab/lookup` | 词典查询（可选 AI 语境解释） |
| GET | `/api/vocab/due` | 今日队列（`countOnly=true` 只返回数量） |
| POST | `/api/vocab/words/[id]/review` | 提交评分，返回下一次到期 |
| GET | `/api/vocab/stats` | 词数、掌握率、到期数、连续天数 |
| GET | `/api/vocab/print` | 打印数据（可选） |
| POST | `/api/vocab/known` | 标记已知词 |

路由骨架：

```ts
import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { prisma } from '@/lib/prisma';

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
  // 只从 user.id 取 userId；zod 校验 query；按 user.id 过滤
  return NextResponse.json({ items: [] });
});
```

要点：

- `userId` 只从 `user.id` 取，绝不从 body/query 取。
- 写操作校验 `bookId` 属于当前用户。
- 分页复用 `src/lib/constants/pagination.ts`。
- 错误用 `src/lib/api-errors.ts`，日志用 `createLogger`。

### 6.5 页面与组件

```
src/app/vocab/page.tsx                 # 生词本总览
src/app/vocab/[bookId]/page.tsx        # 单词列表 + 筛选
src/app/vocab/review/page.tsx          # 今日复习
src/app/vocab/print/page.tsx           # 单词表/默写纸
src/components/vocab/
  vocab-book-card.tsx
  vocab-word-list.tsx
  vocab-word-card.tsx
  vocab-extract-dialog.tsx             # 从错题/笔记提取
  vocab-review-session.tsx             # 四档评分
  vocab-lookup-sheet.tsx               # 点词查义
  vocab-print-options.tsx
```

交互（借 Anki/Yomitan）：

- 复习卡正面：原句挖空；点「显示答案」。
- 背面：单词 + 音标 + 词性 + 释义 + 例句。
- 四档按钮：`重来 / 困难 / 一般 / 简单`；键盘 `1–4`，空格显示答案。
- 顶部进度：`今日 12 / 30`。
- 侧边：难词、已暂停、已掌握。
- 列表卡片：单词、音标、释义首行、状态、到期日、来源错题链接。
- 提取弹窗：原文按词渲染，候选词高亮；勾选后显示释义预览；底部「全选未学」「加入生词本」。

### 6.6 打印

`/vocab/print?bookId=...&mode=...&columns=...`

模式：

- `word`：只印英文，留中文空行（默写）。
- `meaning`：只印中文，留英文空行。
- `both`：英文 + 中文对照。
- `example`：英文例句 + 挖空。

A4，2/3/4 列可选；复用 `@media print` 与 `window.print()`；不引入新 PDF 库。

### 6.7 统计

`/api/vocab/stats`：

- 总词数、新词、学习中、复习中、已掌握、难词。
- 今日到期、今日已复习、连续学习天数。
- 近 30 天新增/复习趋势（可选）。

`/stats` 加「生词」页签；v1 可先在 `/vocab` 顶部显示数字。

### 6.8 与错题/笔记联动

- 错题详情：英语题显示「提取生词」。
- 阅读笔记：`kind=reading` 显示「提取生词」。
- 生词卡片显示来源错题链接（`sourceErrorItemId`）。
- 笔记与生词不建直接外键，避免备份映射复杂；通过文本/知识点关联。

---

## 7. 笔记模块

### 7.1 六类笔记

| kind | 中文 | 默认来源 | 默认模板 | 采集方式 |
|---|---|---|---|---|
| `classroom` | 课堂笔记 | 课堂 | `## 重点` / `## 疑问` / `## 作业` | 拍照 + OCR |
| `summary` | 知识点总结 | 课本 | `## 概念` / `## 公式` / `## 例题` / `## 易错` | 文字 + 公式 + 图 |
| `mistake` | 错题复盘 | 错题 | `## 错因` / `## 正确思路` / `## 变式` | 从错题进入，文字 + 图 |
| `reading` | 阅读摘抄 | 阅读 | `## 原文` / `## 生词` / `## 好句` | 拍照/OCR 或粘贴 |
| `handout` | 资料归档 | 讲义 | 空，直接多图 | 多图上传 |
| `other` | 其他 | 其他 | 空 | 任意 |

- 模板只是预填，可删改。
- 创建时若 `content` 为空，服务端按 kind 填模板；客户端也预填。
- 标题默认：`kindLabel + 日期`；错题复盘用错题标题；资料归档用第一张 OCR 首行或「资料 + 日期」。

`src/lib/notes/note-kind.ts`：

```ts
export const NOTE_KINDS = ['classroom', 'summary', 'mistake', 'reading', 'handout', 'other'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export const NOTE_SOURCE_TYPES = [
  'classroom', 'textbook', 'handout', 'exam', 'reading', 'mistake', 'other',
] as const;
export type NoteSourceType = (typeof NOTE_SOURCE_TYPES)[number];

export const NOTE_KIND_META: Record<NoteKind, { label: string; sourceType: NoteSourceType; template: string }> = {
  classroom: { label: '课堂笔记', sourceType: 'classroom', template: '## 重点\n\n## 疑问\n\n## 作业\n' },
  summary: { label: '知识点总结', sourceType: 'textbook', template: '## 概念\n\n## 公式\n\n## 例题\n\n## 易错\n' },
  mistake: { label: '错题复盘', sourceType: 'mistake', template: '## 错因\n\n## 正确思路\n\n## 变式\n' },
  reading: { label: '阅读摘抄', sourceType: 'reading', template: '## 原文\n\n## 生词\n\n## 好句\n' },
  handout: { label: '资料归档', sourceType: 'handout', template: '' },
  other: { label: '其他', sourceType: 'other', template: '' },
};
```

### 7.2 来源模型

字段：

- `sourceType`：课堂/课本/讲义/试卷/阅读/错题/其他。
- `sourceLabel`：自由文本，如「人教版八上 第21章」「《The Happy Prince》」「第三章复习提纲」。
- `sourceDate`：课程/阅读发生日期，不等于记录时间。
- `sourceErrorItemId`：错题复盘专用，可跳回原题。

展示：

```
课堂笔记 · 数学 · 2026-11-20 · 人教版八上 第21章
记录人：妈妈
```

筛选：来源类型、日期、学科、知识点、记录人。
搜索：`sourceLabel` 参与全文搜索。

**“家长整理”不作为来源类型**：来源回答“内容从哪来”，记录人回答“谁记的”。家长整理的课堂笔记，来源仍是“课堂”，记录人是家长。

### 7.3 记录人、账号与权限

**账号模式**：家长和孩子各自独立账号；家长用管理员「以某用户身份查看」进入孩子账号记录。

- 孩子自己记：`userId = createdByUserId`。
- 家长 view-as：`userId = 孩子`，`createdByUserId = 家长`。
- 列表/详情显示「记录人」；孩子自己记的显示「我」。
- 支持按记录人筛选。
- 采集页顶部提示：`正在以「老大」的身份记录，记录人：妈妈`。
- 备份导入：`createdByUserId` 用 `userIdMap` 映射；映射不到回退为归属账号。

权限：

- 读/写：归属账号本人；管理员 view-as 可操作。
- 不做跨账号共享；不做 `NoteShare`。
- 兄弟姐妹数据隔离；需要复制时手动导出/导入。

### 7.4 图片

两种模式：

1. **仅附件**：进入 `NoteImage` 画廊，不插入正文。
2. **插入正文**：写入 `![说明](note-image:<id>)`，正文显示。

实现：

- `NoteImage` 存 `ref`、`mimeType`、宽高、顺序、`inline`。
- `MarkdownRenderer` 增加可选 `resolveImageSrc`：

```ts
interface MarkdownRendererProps {
  content?: string | null;
  className?: string;
  resolveImageSrc?: (src: string) => string | undefined;
}
```

笔记页传入：

```ts
resolveImageSrc={(src) =>
  src.startsWith('note-image:') ? `/api/notes/images/${src.slice('note-image:'.length)}` : src
}
```

- 图片接口 `/api/notes/images/[id]` 校验登录与归属。
- 粘贴（Ctrl+V）、拖拽、拍照、相册都支持；上传后压缩，走 `persistImageValue`。
- 拍照默认「仅附件」；粘贴默认「插入正文」；插入时可切换。
- 单条笔记最多 9 张；单张压缩后约 1.5MB；总大小设上限。
- 打印：`img { max-width: 100%; page-break-inside: avoid; }`。
- 备份：`media:` 解析成 data URL。
- **只支持图片**：拒绝 PDF；提示「当前仅支持图片」。

### 7.5 公式

复用 `MarkdownRenderer`（已支持 `remark-math` + `rehype-katex` + `prepareMarkdownMath`）。

加化学支持：

```ts
// src/components/markdown-renderer.tsx
import 'katex/contrib/mhchem';
```

类型声明（如 TS 报缺声明）：

```ts
// src/types/katex-mhchem.d.ts
declare module 'katex/contrib/mhchem';
```

示例：

```md
$\ce{2H2 + O2 -> 2H2O}$

$$\ce{CaCO3 ->[\Delta] CaO + CO2 ^}$$
```

公式工具栏：

- 「公式」按钮：小面板，左输入 LaTeX，右实时预览。
- 选择行内 `$...$` 或块级 `$$...$$`。
- 插入到光标。
- 常用模板：分式、根号、上下标、求和、积分、矩阵、化学方程式。
- 第一版**不做**“图片转公式”；识别不准就保留原图。

### 7.6 OCR

新增 AI 方法 `analyzeNote`：

```ts
async analyzeNote(input: {
  imageBase64: string;
  mimeType: string;
  language?: 'zh' | 'en';
  subject?: string | null;
  candidateTags?: string[];
}): Promise<{
  title: string;
  text: string;
  summary: string;
  tags: string[];
}>;
```

- 返回 JSON：标题、OCR 原文、一句话摘要、候选知识点标签。
- `text` 保留换行、标题、编号；公式尽量输出 LaTeX，识别不准不强行。
- 多图：默认只 OCR 第一张；「识别全部」按钮按需触发。
- 失败：保留图片，提示可重试；不阻塞保存。
- `ocrText` 只读；`content` 可编辑。
- 提供「用 OCR 填充正文」「追加到正文」。

### 7.7 编辑与保存

- 显式保存；`isDirty` 状态。
- `beforeunload` 拦截刷新/关闭。
- 页面内「返回/取消」按钮确认。
- `sessionStorage` 草稿，意外退出可恢复；不自动入库。
- App Router 原生不拦截任意链接点击；第一版只保证刷新/关闭/返回按钮。
- 移动端「编辑/预览」切换；桌面端可分栏。
- 工具栏：加粗、列表、引用、公式、图片、表格。
- 内容用 `react-markdown` 渲染，禁止 `dangerouslySetInnerHTML`，不启用 `rehype-raw`。

### 7.8 列表、详情、搜索

**列表**：

- 时间线，按 `noteDate` 倒序。
- 分组：今天 / 本周 / 更早。
- 卡片：缩略图、标题、类型、来源、学科、标签、记录人、日期。
- 筛选：学科、类型、来源类型、标签、记录人、日期范围。
- 搜索：标题、OCR、正文、来源说明。
- 空状态引导拍照/写总结。

**详情**：

- 头部：标题、类型、来源、记录人、日期、标签。
- 正文：Markdown + 公式 + 图片。
- OCR 原文折叠面板。
- 关联：错题复盘显示原题卡；阅读摘抄显示「提取生词」。
- 操作：编辑、打印、复制 Markdown、删除。
- 相关：同知识点的错题、生词、其他笔记。

**搜索 v1**：

```ts
where: {
  userId: user.id,
  OR: [
    { title: { contains: q } },
    { ocrText: { contains: q } },
    { content: { contains: q } },
    { sourceLabel: { contains: q } },
  ],
}
```

- 限制 `pageSize`，默认 20。
- 数据量大再上 FTS5。

### 7.9 打印

- 详情页 `window.print()`；全局导航已 `print:hidden`。
- 打印内容：标题、来源、记录人、日期、标签、正文、图片、公式。
- 图片不跨页、不超 A4。
- 第一版只打印单条笔记；「按学科/知识点打印合集」后续。

### 7.10 明确不做

- 不做笔记 FSRS 复习。
- 不做 PDF/音频/视频附件。
- 不做兄弟姐妹共享。
- 不做富文本块编辑器/双链。

---

## 8. 导航与首页

### 8.1 移动端 5 格

```
[首页]   [错题本]   [生词]   [笔记]   [更多]
```

- **首页**：今日任务（错题复习 N、生词复习 M）、快速记录、最近笔记。
- **错题本**：现有 `/notebooks`。
- **生词**：今日生词、词库、复习、打印。
- **笔记**：时间线、筛选、搜索、新建。
- **更多**：复习、练习、试卷、真题库、统计、设置、管理、关于。

### 8.2 “更多”页

`src/app/more/page.tsx`：

```
学习
  复习
  练习
  试卷
  真题库
  统计
账户
  设置
  管理（管理员）
  关于/版本
帮助
  使用说明
  反馈
```

### 8.3 桌面端

```
首页 | 错题本 | 生词 | 笔记 | 学习 ▾ | 管理 | 设置
                              ├ 复习
                              ├ 练习
                              ├ 试卷
                              ├ 真题库
                              └ 统计
```

- `src/lib/app-navigation.ts` 拆：

```ts
export const PRIMARY_NAV_ITEMS: NavItem[] = [home, notebooks, vocab, notes];
export const SECONDARY_NAV_ITEMS: NavItem[] = [review, practice, exams, banks, stats];
export const MOBILE_NAV_ITEMS: NavItem[] = [home, notebooks, vocab, notes, more];
```

- `more.match` 覆盖 `/review`、`/practice`、`/exams`、`/banks`、`/stats`、`/more`。
- 桌面端新增 `StudyMenu` 下拉组件。
- `NavKey` 自动从 `translations.en.nav` 推导；新增 `vocab/notes/more/study` 中英文 key。

### 8.4 首页

- 保留现有 Hero 三块统计（错题本、错题、今日错题复习）。
- Hero 下方新增「今日任务」卡：
  - 错题复习 N → `/review`
  - 生词复习 M → `/vocab/review`
- 新增「快速记录」2×2：
  - 拍错题（现有流程）
  - 拍笔记 → `/notes/new?kind=classroom`
  - 拍阅读提生词 → `/vocab?capture=1`
  - 手动输入（现有流程）
- 新增「最近笔记」3 条 → `/notes`。
- 现有错题录入面板保留在下方；避免一次大改首页。

### 8.5 `mobileNavFourth` 兼容

- 新导航不再使用 `mobileNavFourth`。
- `User.mobileNavFourth` 字段保留，兼容旧备份/旧 API；不再影响底部导航。
- 移除设置里的「手机第 4 个入口」选项。
- `getMobileNavItems()` 不再接收 `fourth`；`MobileNavContext` 可简化或移除。
- 更新相关测试与文案。

---

## 9. AI 接入

### 9.1 三个方法

在 `BaseAIProvider` 增加：

```ts
async recognizeText(input: {
  imageBase64: string;
  mimeType: string;
  language?: 'zh' | 'en';
}): Promise<{ text: string }>;

async analyzeNote(input: NoteAnalysisInput): Promise<NoteAnalysisResult>;

async explainVocabulary(input: {
  word: string;
  sentence?: string | null;
  gradeSemester?: string | null;
  language?: 'zh' | 'en';
}): Promise<{
  meaningZh: string;
  usage: string;
  exampleEn: string;
  exampleZh: string;
}>;
```

同步修改：

- `src/lib/ai/types.ts`：`AIService` 加三个方法；新增输入/结果类型。
- `src/lib/ai/base-provider.ts`：实现三个方法，`this.run({ task: ... })`。
- `src/lib/ai/prompts/recognize-text.ts`、`note.ts`、`vocab.ts`；`prompts/index.ts` 导出。
- `src/lib/ai/schema.ts`：zod schema + parse。
- `CompletionTask` 加 `'recognize-text' | 'note-analyze' | 'vocab-explain'`。

### 9.2 提示词

**recognizeText**

- 提取图片中的全部文字。
- 保留换行、标题、编号、列表。
- 不总结、不改写。
- 公式尽量输出 LaTeX。

**analyzeNote**

- 输出 JSON：`{ title, text, summary, tags }`。
- `text` 是 OCR 原文。
- `summary` 一句话。
- `tags` 只能从候选知识点中选；没有合适就空数组。
- 面向该年级学生，不超纲。

**explainVocabulary**

- 结合原句解释词义。
- 给出词性、搭配、一个简单例句。
- 中文释义面向该年级学生。

### 9.3 额度与授权

- `AI_USAGE_KINDS` 加 `'vocab'`、`'note'`。
- `recognizeText` / `analyzeNote`：`consumeAiQuota(user, 'note')`。
- `explainVocabulary`：`consumeAiQuota(user, 'vocab')`。
- 本地提取/查词不调 AI，不消耗额度、不需要 AI 授权。
- 未同意 AI 数据授权时，`consumeAiQuota` 返回 403；本地功能仍可用。
- 管理员 view-as 时，AI 用量记在被查看的孩子账号下（沿用现有行为）。

### 9.4 成本控制

- 生词提取默认不调 AI。
- 语境解释按需点击；同一 `word + sentence` 的结果缓存到 `VocabWord`。
- 笔记多图默认只 OCR 第一张；「识别全部」按需。
- 失败降级：OCR 失败保留图片；解释失败显示 ECDICT 释义。
- 管理员可设每日 AI 次数上限（现有能力）。

---

## 10. 备份

### 10.1 用 `BACKUP_EXTENSIONS`，不改 `BACKUP_VERSION`

`src/lib/backup-extensions.ts` 已为 fork 预留：

```
extensions.vocab
extensions.notes
```

各自带版本号（v1），不占用上游 `BACKUP_VERSION`（当前 31）。

### 10.2 注册

```
src/lib/backup/vocab-extension.ts
src/lib/backup/notes-extension.ts
src/lib/backup/register-fork-extensions.ts
```

`register-fork-extensions.ts`：

```ts
import { BACKUP_EXTENSIONS } from '@/lib/backup-extensions';
import { vocabBackupExtension } from './vocab-extension';
import { notesBackupExtension } from './notes-extension';

BACKUP_EXTENSIONS.push(vocabBackupExtension, notesBackupExtension);
```

`src/app/api/export/route.ts` 和 `src/app/api/import/route.ts` 顶部：

```ts
import '@/lib/backup/register-fork-extensions';
```

### 10.3 生词扩展

`export`：

- 按 `ctx.userIds` 导出 `VocabBook`、`VocabWord`、`VocabReviewLog`、`KnownWord`。
- 不导出 `DictionaryEntry`。
- 返回 `{ books, words, reviews, knownWords }`。

`import`：

- `ctx.tx` 创建；重新生成 ID；维护 `bookIdMap`、`wordIdMap`。
- `userId` 用 `ctx.userIdMap`。
- `sourceErrorItemId` 用 `ctx.errorItemIdMap`，映射不到置 null。
- 标签关系用 `ctx.tagIdMap`；映射不到按名称+学科查系统标签，仍找不到跳过。
- 返回导入条数。

### 10.4 笔记扩展

`export`：

- 导出 `Note` + `NoteImage` + 标签关系。
- 图片：`media:` 用 `resolveImageToDataUrl` 转 data URL；文件会变大，但可跨机器恢复。
- 返回 `{ notes: [{ ...note, images, tagNames }] }`。

`import`：

- 创建 `Note`；`subjectId` 用 `ctx.subjectIdMap`，映射不到置 null。
- `createdByUserId` 用 `ctx.userIdMap`，映射不到回退为 `userId`。
- `sourceErrorItemId` 用 `ctx.errorItemIdMap`，映射不到置 null。
- 标签用 `ctx.tagIdMap`，再回退按名称查。
- 图片 v1 直接存 data URL（inline 模式无 I/O）；S3 模式在扩展内 `persistImageValue`，慢但可接受。
- 返回导入条数。

### 10.5 兼容

- 旧版备份没有 `extensions`：跳过，不报错。
- 新版本程序导入旧备份：生词/笔记为空，正常。
- 旧程序导入新备份：未注册的 `extensions` key 跳过并 warn（上游已有行为）。
- `data-backup.test.ts` 增加生词/笔记往返测试。

---

## 11. 文件改动清单

### 11.1 数据库与脚本

```
prisma/schema.prisma
prisma/migrations/2026XXXX_add_vocab_and_notes/migration.sql
prisma/seed-data/ecdict-core.ndjson.gz
scripts/build-ecdict-min.mjs
scripts/seed-dictionary.ts
package.json（ts-fsrs、seed 脚本）
```

### 11.2 业务逻辑

```
src/lib/vocab/tokenize.ts
src/lib/vocab/lemma.ts
src/lib/vocab/dictionary.ts
src/lib/vocab/candidates.ts
src/lib/vocab/scheduler.ts
src/lib/vocab/service.ts
src/lib/vocab/schemas.ts
src/lib/notes/note-kind.ts
src/lib/notes/service.ts
src/lib/notes/search.ts
src/lib/notes/schemas.ts
src/lib/notes/unsaved-changes.ts
```

### 11.3 AI

```
src/lib/ai/prompts/recognize-text.ts
src/lib/ai/prompts/note.ts
src/lib/ai/prompts/vocab.ts
src/lib/ai/prompts/index.ts
src/lib/ai/types.ts
src/lib/ai/base-provider.ts
src/lib/ai/schema.ts
src/lib/ai/response-parser.ts（如需新 parse 入口）
src/lib/ai-quota.ts
src/types/katex-mhchem.d.ts
```

### 11.4 API

```
src/app/api/vocab/books/route.ts
src/app/api/vocab/books/[id]/route.ts
src/app/api/vocab/words/route.ts
src/app/api/vocab/words/[id]/route.ts
src/app/api/vocab/words/[id]/review/route.ts
src/app/api/vocab/words/bulk/route.ts
src/app/api/vocab/extract/route.ts
src/app/api/vocab/lookup/route.ts
src/app/api/vocab/due/route.ts
src/app/api/vocab/stats/route.ts
src/app/api/vocab/known/route.ts
src/app/api/notes/route.ts
src/app/api/notes/[id]/route.ts
src/app/api/notes/analyze/route.ts
src/app/api/notes/images/[id]/route.ts
src/app/api/notes/stats/route.ts
```

### 11.5 页面与组件

```
src/app/vocab/page.tsx
src/app/vocab/[bookId]/page.tsx
src/app/vocab/review/page.tsx
src/app/vocab/print/page.tsx
src/app/notes/page.tsx
src/app/notes/new/page.tsx
src/app/notes/[id]/page.tsx
src/app/more/page.tsx
src/components/vocab/*
src/components/notes/*
src/components/study-menu.tsx
```

### 11.6 集成

```
src/lib/app-navigation.ts
src/components/app-shell.tsx
src/app/page.tsx
src/components/home-hero.tsx（或新增 today-tasks.tsx / quick-capture.tsx）
src/components/error-detail/*（提取生词、写复盘）
src/components/settings/mobile-nav-preference-setting.tsx（移除/停用）
src/contexts/MobileNavContext.tsx（简化/移除）
src/lib/i18n/zh.ts
src/lib/i18n/en.ts
```

### 11.7 备份

```
src/lib/backup/vocab-extension.ts
src/lib/backup/notes-extension.ts
src/lib/backup/register-fork-extensions.ts
src/app/api/export/route.ts
src/app/api/import/route.ts
src/__tests__/integration/data-backup.test.ts
```

### 11.8 打包与文档

```
Dockerfile
docker-entrypoint.sh
packaging/runtime/launcher.js
scripts/package/build.mjs
README.md
README.en.md
doc/PLAN_VOCAB_NOTES.md（本文）
```

### 11.9 测试

```
src/__tests__/unit/vocab/tokenize.test.ts
src/__tests__/unit/vocab/candidates.test.ts
src/__tests__/unit/vocab/scheduler.test.ts
src/__tests__/unit/notes/note-kind.test.ts
src/__tests__/unit/notes/search.test.ts
src/__tests__/unit/notes/unsaved-changes.test.ts
src/__tests__/integration/vocab.test.ts
src/__tests__/integration/notes.test.ts
src/__tests__/integration/note-author.test.ts
e2e/vocab.spec.ts
e2e/notes.spec.ts
e2e/navigation.spec.ts
```

---

## 12. 实施计划

### 阶段 1：数据层 + 词典（3–4 天）

- Prisma 模型/迁移/反向关系。
- `ts-fsrs` 依赖。
- ECDICT 核心 NDJSON + seed 脚本。
- 可选全量导入。
- Docker/entrypoint/packaging 同步。
- 单元测试：词典导入、词形、核心筛选。

验收：

- `npm run seed:dictionary` 后能查到核心词。
- `--full` 能补全量词条，核心词 `isCore` 不变。
- 迁移在旧库上成功。

### 阶段 2：生词（5–7 天）

- 生词本/单词 CRUD。
- 查词、分词、候选、批量入库。
- FSRS 复习 + 今日队列。
- 打印页。
- 错题详情「提取生词」。
- 首页今日生词数。
- 测试。

验收：

- 英语阅读错题 → 选 10 个词 → 当天复习 → 四档评分 → 到期日正确。
- 一个词形只生成一张卡。
- 低于年级的词默认不出现。
- 打印默写纸正常。

### 阶段 3：笔记（5–7 天）

- `Note`/`NoteImage` + API。
- 六类模板、来源、记录人。
- 采集页（拍照/粘贴/多图）。
- OCR/标题/标签。
- 图片画廊 + 正文内嵌。
- 公式工具栏 + mhchem。
- 列表/详情/搜索/打印。
- 显式保存 + 离开提醒。
- 测试。

验收：

- 家长 view-as 记录，显示「记录人：妈妈」。
- 知识点总结 `\ce{H2SO4}` 正常渲染/打印。
- 资料归档 PDF 被拒绝。
- 图片附件/内嵌都能打印。
- 搜索命中 OCR/标题/来源。

### 阶段 4：导航 + 首页 + 备份 + 收尾（3–4 天）

- 5 tab 导航 + `/more` + 桌面「学习」下拉。
- 首页「今日任务/快速记录/最近笔记」。
- 停用 `mobileNavFourth`。
- 备份扩展 + 往返测试。
- 统计页生词页签。
- lint/unit/integration/e2e。
- 文档。

验收：

- 底部 5 tab 正常；更多页可用；桌面下拉正常。
- 两个孩子数据隔离；管理员 view-as 可见。
- 备份导出/导入完整恢复。
- 现有错题/复习/打印无回归。

### 提交拆分

1. `feat: 新增生词与笔记数据模型`
2. `feat: 导入 ECDICT 核心词典并支持全量`
3. `feat: 生词本与 FSRS 复习`
4. `feat: 从英语错题提取生词`
5. `feat: 六类笔记与来源/记录人`
6. `feat: 笔记图片与公式`
7. `feat: 重构底部导航与首页`
8. `feat: 生词/笔记备份扩展`
9. `test: 生词与笔记测试`
10. `docs: 更新生词与笔记说明`

每个提交独立通过 lint/test。

---

## 13. 验收标准

### 生词

- [ ] 英语错题详情有「提取生词」，返回候选并可批量入库。
- [ ] `run/running/ran` 只生成一张卡。
- [ ] 低于年级的词默认不出现；「已认识」后不再出现。
- [ ] 今日队列 = 新词额度 + 到期复习。
- [ ] 四档评分能正确改变下次到期。
- [ ] 连续答对且 `stability >= 30`、`reps >= 3` 显示已掌握。
- [ ] 连续错 4 次标为难词。
- [ ] 打印支持英文/中文/对照/例句挖空。
- [ ] 两个孩子互相看不到对方的生词本。

### 笔记

- [ ] 六类笔记都能创建，模板预填。
- [ ] 拍照/粘贴/多图可保存；OCR 失败也能保存原图。
- [ ] 标题、OCR、正文、学科、标签、来源可编辑。
- [ ] 列表和详情显示记录人；支持按记录人筛选。
- [ ] 家长 view-as 记录，归属孩子、记录人为家长。
- [ ] 资料归档拒绝 PDF，只接受图片。
- [ ] 附件图和正文内嵌图都能显示、打印。
- [ ] `\ce{}` 化学公式正常渲染、打印。
- [ ] 按学科/类型/来源/标签/日期筛选；搜索命中 OCR/标题/来源。
- [ ] 显式保存；刷新/关闭有提醒；草稿可恢复。
- [ ] 打印内容不含导航/按钮。

### 导航与通用

- [ ] 底部 5 tab：首页/错题本/生词/笔记/更多。
- [ ] `/more` 可进入复习/练习/试卷/真题库/统计/设置。
- [ ] 桌面「学习」下拉正常。
- [ ] `mobileNavFourth` 不再影响底部导航。
- [ ] 导出备份包含 `extensions.vocab` / `extensions.notes`，导入完整恢复。
- [ ] `npm run lint`、`npm run test:unit`、`npm run test:integration` 通过。
- [ ] 现有错题、复习、打印、备份无回归。

---

## 14. 测试计划

### 单元

- `tokenize`：连字符、撇号、大小写、标点。
- `lemma`：规则变化、不规则变化、查不到。
- `candidates`：年级过滤、已知词、排序、截断。
- `scheduler`：四档评分、状态映射、掌握/难词。
- `note-kind`：六类模板、默认来源。
- `search`：查询构造、过滤条件。
- `unsaved-changes`：dirty 状态。
- Markdown/mhchem：`\ce{H2SO4}` 渲染。

### 集成

- 生词本/单词 CRUD、权限（跨用户不可见）。
- 提取→批量入库→复习→到期。
- 笔记 CRUD、来源、记录人（view-as 场景）。
- 笔记图片持久化/读取。
- 备份扩展往返：生词、笔记、图片、标签、来源、记录人。
- 旧备份无 `extensions` 导入。

### E2E

- 英语错题提取生词 → 复习 → 打印。
- 拍笔记 → OCR → 保存 → 搜索 → 打印。
- 家长 view-as → 记录 → 退出 → 孩子看到。
- 底部导航/更多页/桌面下拉。

---

## 15. 风险与取舍

| 风险 | 影响 | 对策 |
|---|---|---|
| 全量词典体积/导入慢 | 磁盘、首次启动 | 默认核心；全量显式命令；分批+VACUUM |
| 安卓单机版装不下全量 | 安装包过大 | 安卓只用核心；全量仅 Docker/桌面 |
| ECDICT 噪声 | 候选词质量 | 提取只用 `isCore` + 考纲/词频过滤 |
| 手写笔记 OCR 差 | 文字不可用 | 原图永久保留；OCR 只做搜索；不阻塞保存 |
| 导航重构回归 | 现有页面入口错乱 | 拆 primary/secondary；更新测试；保留旧路由 |
| `mobileNavFourth` 兼容 | 旧设置失效 | 字段保留、UI 停用；不删数据库列 |
| 图片内嵌 token 越权 | 数据泄露 | `/api/notes/images/[id]` 校验归属 |
| 备份图片体积 | 导出变大 | 压缩；后续可加“不含图片”选项 |
| 记录人映射丢失 | 备份后作者错 | `userIdMap` 映射，失败回退归属账号 |
| mhchem 类型/打包 | TS 报错/渲染失败 | 类型声明；渲染测试；打印测试 |
| 未保存内容丢失 | 用户体验 | 显式保存 + beforeunload + sessionStorage 草稿 |
| AI 成本 | 账单 | 提取不调 AI；按需解释；多图默认第一张；额度 |

---

## 16. 默认参数

| 参数 | 默认值 | 位置 |
|---|---|---|
| 核心词典规模 | 2–3 万 | seed 脚本 |
| 生词每日新词 | 15 | `VocabBook.newPerDay` |
| 目标记忆率 | 0.9 | `VocabBook.desiredRetention` |
| 难词阈值 | `lapses >= 4` | scheduler |
| 掌握阈值 | `stability >= 30 && reps >= 3` | scheduler |
| 笔记单图上限 | 9 张 | API 校验 |
| 单图压缩后 | ~1.5MB | 图片管线 |
| 笔记列表分页 | 20 | API |
| 笔记搜索 | `contains` v1 | API |
| 生词候选上限 | 50 | extract API |
| 提取文本上限 | 20,000 字符 | extract API |
| 打印列数 | 2/3/4 可选 | 打印页 |
| AI 多图 OCR | 默认第一张 | analyzeNote |

---

## 17. 后续可扩展

- 管理端“词典管理”：核心/全量、词条数、导入进度。
- 笔记按学科/知识点打印合集。
- 图片转公式（框选 → AI → LaTeX）。
- PDF/音频附件。
- 兄弟姐妹复制笔记。
- 笔记转复习卡。
- 笔记 FTS5 全文搜索。
- 生词词根/词缀、同义词、例句朗读。
- 移动端全局“+”拍照 FAB。
- 家长跨孩子“最近笔记/生词”总览。

---

## 18. 快速命令

```bash
# 依赖
npm install ts-fsrs

# 迁移
npx prisma migrate dev --name add_vocab_and_notes

# 核心词典
npm run seed:dictionary

# 全量词典
npm run seed:dictionary -- --full --file ./data/ecdict-full.ndjson.gz

# 开发
npm run dev

# 校验
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
```

Docker：

```yaml
services:
  wrong-notebook:
    image: ghcr.io/margrop/wrong-notebook:latest
    environment:
      - NEXTAUTH_URL=https://note.example.com
      - TZ=Asia/Shanghai
      - ECDICT_MODE=core # 或 full
    volumes:
      - ./data:/app/data
      - ./config:/app/config
```

---

## 19. 开发前检查清单

- [ ] `ts-fsrs` 版本确认，API 与示例一致。
- [ ] ECDICT 核心 NDJSON 生成并校验字段。
- [ ] 迁移在现有 `data/` 库副本上跑通。
- [ ] 现有 lint/test 基线通过。
- [ ] 导航重构前备份 `app-navigation.ts` 相关测试。
- [ ] 备份扩展的 `userIdMap` / `errorItemIdMap` / `tagIdMap` 行为确认。
- [ ] 图片接口鉴权与 `media:` 解析确认。
- [ ] mhchem 在客户端和打印预览都验证。

---

以上为最终方案。按阶段 1 → 2 → 3 → 4 实施；每阶段结束跑 lint + unit + integration，阶段 4 跑 e2e。

## 20. 实现记录（2026-12-06）

- 新增 `DictionaryForm` 表，用 ECDICT `lemma.en.txt` 生成词形映射，解决 SQLite 无法高效反查 `exchange` 的问题。
- `ts-fsrs` 固定 `6.0.1`；因方案的数据模型没有 `learning_steps`，调度采用同版本的 `fsrs()`（短期步骤关闭），并把 `learning_steps` 不持久化。
- 核心词典：`prisma/seed-data/ecdict-core.ndjson.gz`，约 27,143 词条 + 31,940 词形；`--full` 生成全量。
- 笔记图片使用临时 token `note-image-temp:<clientKey>`，保存后重写为 `note-image:<id>`；备份导入时同样重写。
- 笔记保存支持 `tagIds` 与 `tagNames`；UI 使用标签名称输入，服务端解析为 ID。
- 生词/笔记备份通过 `BACKUP_EXTENSIONS` 注册为 `vocab` / `notes`，不改变 `BACKUP_VERSION`。
