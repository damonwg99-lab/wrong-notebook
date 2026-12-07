# 统一录入（错题 / 生词 / 笔记）实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让首页成为错题、生词、笔记的统一录入入口，三种类型共用拍照流程和一套 `ImportTask` 任务列表，删除二开新增的 `AsyncJob`。

**Architecture:** 给 `ImportTask` 增加 `kind`（question / vocab / note）与通用结果字段，创建和执行按 kind 分派；生词任务完成于 `review` 由用户勾选候选词，笔记任务直接创建 `Note` 并置 `saved`；错题链路保持原样。前端首页分两层（类型 / 输入方式），任务列表与顶栏统一展示三种任务。

**Tech Stack:** Next.js 16 App Router、React 19、TypeScript、Prisma 5 + SQLite、Vitest、Playwright。

**Spec:** `doc/superpowers/specs/2026-12-07-unified-import-design.md`

## Global Constraints

- 所有回复、代码注释、commit message 使用简体中文；commit 格式 `<type>: <描述>`。
- Lint 必须零警告（`npm run lint`），不使用 `any`。
- 只能在服务端运行的模块首行 `import "server-only"`。
- Prisma 变更使用正式迁移并提交 `prisma/migrations/`；迁移必须兼容 `PRESERVE_EXISTING_DATA=true`。
- 备份导出不包含 `ImportTask`，本次不修改 `BACKUP_VERSION`（当前 31）。
- 不改动错题校对页 `CorrectionEditor`、`ImportBatch` 批次逻辑和自动入库行为。
- 生词文字/文件提取不建任务、不消耗 AI 额度、不要求 AI 数据授权。
- 三种 kind 的 `imageData` 在 `saved` 时清空，`review` / `failed` 保留。
- 测试命令：单测 `npx vitest run <path>`；全量 `npm run test:unit && npm run test:integration`。
- 每个任务结束独立提交，提交前跑该任务的测试与 `npm run lint`。

## Review Focus

1. **生词任务候选为空**：用户打开任务应看到「未提取到生词，可重试」而不是空白页；对应测试在 Task 6。
2. **笔记 OCR 失败**：仍应生成一条带原图的空笔记，`link` 可打开；对应测试在 Task 4。
3. **重复提交候选词**：连点「加入生词本」不能重复加词；对应测试在 Task 5。
4. **类型与目标错配**：首页切到生词后拍照，任务必须带 `targetVocabBookId` 而不是错题本；对应测试在 Task 8。
5. **删除 AsyncJob 后的残留引用**：`/vocab/[bookId]`、迁移测试、e2e 不能因删除而编译失败；对应测试在 Task 10。

---

### Task 1: 数据模型与共享类型

**Files:**
- Modify: `prisma/schema.prisma`（`ImportTask` 模型，删除 `AsyncJob` 留到 Task 10）
- Create: `prisma/migrations/<timestamp>_unify_import_task_kinds/migration.sql`
- Modify: `src/lib/import/import-task-types.ts`
- Modify: `src/lib/import/import-task-format.ts`（如存在类型依赖）
- Test: `src/__tests__/unit/import-task-kinds.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `IMPORT_TASK_KINDS = ['question', 'vocab', 'note'] as const`
  - `type ImportTaskKind = (typeof IMPORT_TASK_KINDS)[number]`
  - `interface VocabTaskResult { candidates: VocabCandidate[]; textLength: number }`
  - `interface NoteTaskResult { noteId: string; title: string; text: string; summary: string; tags: string[]; ocrFailed?: boolean }`
  - `type ImportTaskResult = ParsedQuestion | VocabTaskResult | NoteTaskResult`
  - `ImportTaskSummary` 新增 `kind: ImportTaskKind`、`targetVocabBookId: string | null`、`noteKind: string | null`、`entityType: string | null`、`entityId: string | null`、`link: string | null`
  - `ImportTaskDetail.result` 改为 `ImportTaskResult | null`

- [ ] **Step 1: 写失败测试**

```ts
// src/__tests__/unit/import-task-kinds.test.ts
import { IMPORT_TASK_KINDS, isImportTaskKind } from '@/lib/import/import-task-types';

it('识别三种导入任务类型', () => {
  expect(IMPORT_TASK_KINDS).toEqual(['question', 'vocab', 'note']);
  expect(isImportTaskKind('vocab')).toBe(true);
  expect(isImportTaskKind('other')).toBe(false);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/unit/import-task-kinds.test.ts`
Expected: FAIL，`isImportTaskKind` 未导出。

- [ ] **Step 3: 修改 schema 与类型**

`ImportTask` 增加：

```prisma
kind              String  @default("question")
targetVocabBookId String?
noteKind          String?
entityType        String?
entityId          String?
link              String?
```

在 `import-task-types.ts` 增加常量、`isImportTaskKind()`、两个结果类型，并更新 `ImportTaskSummary` / `ImportTaskDetail`。

- [ ] **Step 4: 生成并提交迁移**

Run: `npx prisma migrate dev --name unify_import_task_kinds`
Expected: 生成迁移且应用到开发库；`npx prisma generate` 成功。

- [ ] **Step 5: 运行测试与 lint**

Run: `npx vitest run src/__tests__/unit/import-task-kinds.test.ts && npm run lint`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add prisma prisma/migrations src/lib/import/import-task-types.ts src/__tests__/unit/import-task-kinds.test.ts
git commit -m "feat: 为识别任务增加类型与结果字段"
```

---

### Task 2: 按 kind 解析结果与摘要

**Files:**
- Modify: `src/lib/import/import-tasks.ts`（`summarySelect`、`parseResult`、`toSummary`、`toDetail`、`executeTask`、`retryImportTask`）
- Modify: `src/lib/import/import-task-types.ts`
- Test: `src/__tests__/unit/import-task-result.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `ImportTaskKind`、`ImportTaskResult`
- Produces:
  - `export function parseTaskResult(kind: ImportTaskKind, raw: string | null): ImportTaskResult | null`
  - `export function taskExcerpt(kind: ImportTaskKind, result: ImportTaskResult | null): string | null`
  - `listImportTasks()` / `getImportTask()` 返回值包含新字段

- [ ] **Step 1: 写失败测试**

```ts
// src/__tests__/unit/import-task-result.test.ts
import { parseTaskResult, taskExcerpt } from '@/lib/import/import-tasks';

it('按 kind 解析生词与笔记结果', () => {
  const vocab = JSON.stringify({ candidates: [{ lemma: 'run' }], textLength: 10 });
  expect(parseTaskResult('vocab', vocab)).toMatchObject({ candidates: [{ lemma: 'run' }] });
  expect(taskExcerpt('vocab', parseTaskResult('vocab', vocab))).toBe('提取到 1 个生词');

  const note = JSON.stringify({ noteId: 'n1', title: '课堂笔记', text: '正文', summary: '摘要', tags: [] });
  expect(parseTaskResult('note', note)).toMatchObject({ noteId: 'n1' });
  expect(taskExcerpt('note', parseTaskResult('note', note))).toBe('课堂笔记');
});

it('错题结果仍按 ParsedQuestion 解析', () => {
  const question = JSON.stringify({ questionText: '求 x', answerText: '1', analysis: '略' });
  expect(parseTaskResult('question', question)).toMatchObject({ questionText: '求 x' });
  expect(taskExcerpt('question', parseTaskResult('question', question))).toBe('求 x');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/unit/import-task-result.test.ts`
Expected: FAIL，`parseTaskResult` 未导出。

- [ ] **Step 3: 实现解析与摘要**

- `parseTaskResult(kind, raw)`：`question` 走 `ParsedQuestionSchema`；`vocab` 校验 `{ candidates: array, textLength: number }`；`note` 校验 `{ noteId: string, title: string, text: string }`。
- `taskExcerpt`：question 取题干前 80 字；vocab 返回 `提取到 N 个生词`；note 返回标题或正文首行前 80 字。
- `summarySelect` 增加 `kind/targetVocabBookId/noteKind/entityType/entityId/link`。
- `toSummary` 使用 `taskExcerpt` 和新的 `hasResult`（`parseTaskResult` 非空）。
- `toDetail` 返回 kind 与对应 result。
- `executeTask`、`retryImportTask` 中所有 `parseResult` 调用改为 `parseTaskResult(task.kind as ImportTaskKind, ...)`。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/unit/import-task-result.test.ts src/__tests__/integration/import-tasks.test.ts`
Expected: PASS（后者如因新字段报错，更新断言）。

- [ ] **Step 5: 提交**

```bash
git add src/lib/import src/__tests__/unit/import-task-result.test.ts
git commit -m "feat: 识别任务按类型解析结果与摘要"
```

---

### Task 3: 创建任务支持三种 kind

**Files:**
- Modify: `src/lib/import/import-tasks.ts`（schema、`createPendingImportTask`、`quotaKindOf`、`createImportTask`）
- Modify: `src/lib/import/import-task-client.ts`（`CreateImportTaskInput`）
- Modify: `src/app/api/import-tasks/route.ts`
- Test: `src/__tests__/integration/import-task-kinds-api.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `ImportTaskKind`
- Produces:
  - `CreateImportTaskInput` 新增 `kind?: ImportTaskKind`、`targetVocabBookId?: string`、`noteKind?: NoteKind`
  - `POST /api/import-tasks` 接受 `kind`，缺省 `question`
  - `createImportTask(user, raw, measured)` 按 kind 分派校验

- [ ] **Step 1: 写失败测试**

```ts
// src/__tests__/integration/import-task-kinds-api.test.ts
it('创建生词任务时记录目标生词本且不校验错题本', async () => {
  const res = await createTask({ kind: 'vocab', targetVocabBookId: book.id, imageBase64: DATA_URL });
  expect(res.kind).toBe('vocab');
  expect(res.targetVocabBookId).toBe(book.id);
});

it('创建笔记任务时记录笔记类型与学科', async () => {
  const res = await createTask({ kind: 'note', noteKind: 'classroom', targetSubjectId: subject.id, imageBase64: DATA_URL });
  expect(res.kind).toBe('note');
  expect(res.noteKind).toBe('classroom');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/integration/import-task-kinds-api.test.ts`
Expected: FAIL，kind 被丢弃或校验失败。

- [ ] **Step 3: 实现创建分派**

- 路由先解析 `kind`（`z.enum(IMPORT_TASK_KINDS).default('question')`），按 kind 选择 schema：
  - question：现有 `createImportTaskSchema`
  - vocab：`imageBase64` + `targetVocabBookId`（可选）
  - note：`imageBase64` + `noteKind` + `targetSubjectId`（可选）
- `createPendingImportTask` 写入 `kind/targetVocabBookId/noteKind`；`ownsNotebook` 只校验 `kind=question`；vocab 校验生词本归属，note 校验学科归属。
- mode：`vocab` 强制 `review`，`note` 强制 `auto`，question 保持现有规则。
- `quotaKindOf` 改为接收整个任务输入：question → 现有 `analyze/reanswer`；vocab → `vocab`；note → `note`。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/integration/import-task-kinds-api.test.ts src/__tests__/integration/import-tasks.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/import src/app/api/import-tasks src/__tests__/integration/import-task-kinds-api.test.ts
git commit -m "feat: 识别任务创建支持生词与笔记类型"
```

---

### Task 4: 执行分支（生词识别 / 笔记 OCR）

**Files:**
- Modify: `src/lib/import/import-tasks.ts`（`executeTask` 分派、新增 `executeVocabTask` / `executeNoteTask`）
- Modify: `src/lib/import/import-cleanup.ts`（按 kind 保留与清理）
- Test: `src/__tests__/integration/import-task-execute-kinds.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `parseTaskResult`；`getAIService`、`extractCandidates`、`createNote`、`updateNote`
- Produces:
  - `executeVocabTask(task)`：OCR → `extractCandidates` → `status=review`
  - `executeNoteTask(task)`：`analyzeNote` → 创建/更新 Note → `status=saved`，`entityType='note'`、`entityId`、`link`

- [ ] **Step 1: 写失败测试**

```ts
// src/__tests__/integration/import-task-execute-kinds.test.ts
it('生词任务完成后进入 review 并保存候选', async () => {
  const task = await runTask({ kind: 'vocab' });
  expect(task.status).toBe('review');
  expect(task.result.candidates.length).toBeGreaterThan(0);
});

it('笔记任务直接建笔记并置 saved', async () => {
  const task = await runTask({ kind: 'note' });
  expect(task.status).toBe('saved');
  expect(task.entityType).toBe('note');
  expect(task.link).toBe(`/notes/${task.entityId}?edit=1`);
});

it('笔记 OCR 失败仍建空笔记并标记失败', async () => {
  mockAnalyzeNote.mockRejectedValue(new Error('OCR down'));
  const task = await runTask({ kind: 'note' });
  expect(task.status).toBe('failed');
  expect(task.entityId).toBeTruthy();
});

it('笔记任务重试复用已有笔记，不重复创建', async () => {
  mockAnalyzeNote.mockRejectedValueOnce(new Error('OCR down'));
  const task = await runTask({ kind: 'note' });
  mockAnalyzeNote.mockResolvedValueOnce(successResult);
  const retried = await retryTask(task.id);
  expect(retried.entityId).toBe(task.entityId);
  expect(await countNotes()).toBe(1);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/integration/import-task-execute-kinds.test.ts`
Expected: FAIL，生词任务进入错题 saving 分支。

- [ ] **Step 3: 实现执行分支**

- `executeTask` 顶部：

```ts
if (task.kind === 'vocab') return executeVocabTask(task);
if (task.kind === 'note') return executeNoteTask(task);
```

- `executeVocabTask`：`ai.recognizeText` → `extractCandidates(userId, { kind: 'text', text }, { bookId: targetVocabBookId })` → 写 `result`、`status='review'`、`finishedAt`。候选为空也置 `review`，由前端提示。
- `executeNoteTask`：`ai.analyzeNote` → 若 `entityId` 存在则 `updateNote`，否则 `createNote(userId, userId, { kind, subjectId, title, content, ocrText, tagNames, images })`；成功写 `entityType/entityId/link/status='saved'/finishedAt/imageData=''`；失败先建空笔记再 `markFailed`，保留 `imageData`。
- `import-cleanup` 不按 kind 特判，统一 7 天。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/integration/import-task-execute-kinds.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/import src/__tests__/integration/import-task-execute-kinds.test.ts
git commit -m "feat: 生词与笔记任务执行分支"
```

---

### Task 5: 生词候选提交接口

**Files:**
- Create: `src/app/api/import-tasks/[id]/vocab/route.ts`
- Modify: `src/lib/import/import-tasks.ts`（新增 `confirmVocabTask`）
- Test: `src/__tests__/integration/import-task-vocab-confirm.test.ts`

**Interfaces:**
- Consumes: `bulkAddWords(userId, { bookId, words })`；Task 2 的 `parseTaskResult`
- Produces:
  - `export async function confirmVocabTask(user, id, raw): Promise<NextResponse>`
  - `POST /api/import-tasks/[id]/vocab`，body `{ lemmas: string[] }`

- [ ] **Step 1: 写失败测试**

```ts
it('提交勾选的 lemmas 后写入生词本并置 saved', async () => {
  const res = await postVocab(task.id, { lemmas: ['run', 'apple'] });
  expect(res.status).toBe(200);
  expect(await countWords(book.id)).toBe(2);
  expect((await getTask(task.id)).status).toBe('saved');
});

it('重复提交不会重复加词', async () => {
  await postVocab(task.id, { lemmas: ['run'] });
  await postVocab(task.id, { lemmas: ['run'] });
  expect(await countWords(book.id)).toBe(1);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/integration/import-task-vocab-confirm.test.ts`
Expected: FAIL，404。

- [ ] **Step 3: 实现接口**

- `lemmas` 去重、限制 1–100。
- 校验任务属于当前用户、`kind='vocab'`、`status='review'`。
- 状态抢占：`updateMany({ where: { id, status: 'review' }, data: { status: 'saving' } })`，`count===0` 返回 409。
- 从任务 `result.candidates` 中筛出对应候选，调用 `bulkAddWords`。
- 成功更新 `status='saved'`、`entityType='vocabBook'`、`entityId=bookId`、`link=/vocab/{bookId}`、`imageData=''`、`finishedAt`；失败回滚为 `review`。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/integration/import-task-vocab-confirm.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/api/import-tasks src/lib/import src/__tests__/integration/import-task-vocab-confirm.test.ts
git commit -m "feat: 生词任务候选词提交接口"
```

---

### Task 6: 校对页按 kind 渲染

**Files:**
- Modify: `src/app/import-tasks/[id]/page.tsx`
- Create: `src/components/import-tasks/import-task-detail.tsx`（把页面主体抽成可测试组件）
- Create: `src/components/vocab/vocab-candidate-list.tsx`（从 `vocab-extract-dialog` 抽出列表）
- Modify: `src/components/vocab/vocab-extract-dialog.tsx`
- Test: `src/__tests__/unit/import-task-detail-kinds.test.tsx`

**Interfaces:**
- Consumes: Task 2 的 `ImportTaskDetail.result`；`confirmVocabTask` 客户端封装
- Produces:
  - `<ImportTaskDetail task onConfirmVocab />`（页面只负责取数）
  - `<VocabCandidateList candidates value onChange />`
  - 校对页 `kind='vocab'` 显示候选勾选与「加入生词本」；`kind='note'` 显示「编辑笔记」按钮

- [ ] **Step 1: 写失败测试**

```tsx
it('生词任务显示候选勾选而不是题目校对', () => {
  render(<ImportTaskDetail task={vocabTask} onConfirmVocab={vi.fn()} />);
  expect(screen.getByText('选择生词')).toBeTruthy();
  expect(screen.queryByText('保存错题')).toBeNull();
});

it('生词任务候选为空时提示可重试', () => {
  render(<ImportTaskDetail task={emptyVocabTask} onConfirmVocab={vi.fn()} />);
  expect(screen.getByText('未提取到生词，可重试')).toBeTruthy();
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/unit/import-task-detail-kinds.test.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现分派渲染**

- 校对页先读 `task.kind`。
- `question`：现有分支完全保留（`CorrectionEditor`、`ReviewQueueNav`、`useQuestionSaver`、notebooks 与图片加载）。
- `vocab`：渲染 `VocabCandidateList` + 提交按钮，提交调用新接口；不加载错题本。
- `note`：渲染标题、摘要、图片预览与「编辑笔记」链接 `task.link`。
- 连续校对队列只取 `kind='question'` 的任务。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/unit/import-task-detail-kinds.test.tsx`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/import-tasks src/components/vocab src/lib/import src/__tests__/unit/import-task-detail-kinds.test.tsx
git commit -m "feat: 识别任务详情按类型渲染"
```

---

### Task 7: 任务列表、卡片与顶栏

**Files:**
- Modify: `src/app/import-tasks/page.tsx`
- Modify: `src/components/import-tasks/import-task-card.tsx`
- Modify: `src/lib/hooks/use-import-task-actions.ts`
- Modify: `src/components/import-tasks/import-tasks-indicator.tsx`
- Test: `src/__tests__/unit/import-task-card-kinds.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `ImportTaskSummary` 新字段
- Produces: 卡片按 kind 显示类型标签与动作；`saved && !errorItemId` 只在 `question` 显示「错题已删除」

- [ ] **Step 1: 写失败测试**

```tsx
it('生词任务按钮为选择生词，笔记任务为编辑笔记', () => {
  render(<ImportTaskCard task={{ ...base, kind: 'vocab', status: 'review' }} />);
  expect(screen.getByText('选择生词')).toBeTruthy();

  render(<ImportTaskCard task={{ ...base, kind: 'note', status: 'saved', link: '/notes/n1?edit=1' }} />);
  expect(screen.getByText('编辑笔记')).toBeTruthy();
});

it('笔记任务不会显示错题已删除', () => {
  render(<ImportTaskCard task={{ ...base, kind: 'note', status: 'saved', errorItemId: null }} />);
  expect(screen.queryByText('错题已删除')).toBeNull();
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/unit/import-task-card-kinds.test.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现卡片与队列**

- 卡片按 kind 渲染图标与标签；动作按 kind：
  - question：现有逻辑
  - vocab：`review` → 详情；`saved` → 跳 `link`
  - note：`saved` → 跳 `link`；`failed` → 重试
- 列表页连续校对队列只含 `kind='question'` 且 `status='review'`。
- 顶栏统计所有 kind 的进行中与未读。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/unit/import-task-card-kinds.test.tsx`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/import-tasks src/components/import-tasks src/lib/hooks src/__tests__/unit/import-task-card-kinds.test.tsx
git commit -m "feat: 识别任务列表按类型展示"
```

---

### Task 8: 首页类型切换与拍照

**Files:**
- Create: `src/components/home/import-type-switch.tsx`
- Create: `src/components/home/import-input-switch.tsx`
- Create: `src/lib/hooks/use-unified-import.ts`
- Modify: `src/app/page.tsx`
- Modify: `src/lib/ui-preferences.ts`
- Test: `src/__tests__/unit/home-unified-import.test.tsx`

**Interfaces:**
- Consumes: `useQuestionImport`（question）；`createImportTask`（vocab/note 单图）；`UploadZone`
- Produces:
  - `type ImportKind = 'question' | 'vocab' | 'note'`
  - `useUnifiedImport({ kind, targetVocabBookId, noteKind, targetSubjectId })` 返回 `selectImage`、`analysisStep`、`pendingTask`
  - 生词/笔记拍照只允许单图、单区域，不显示来源，不创建 `ImportBatch`

- [ ] **Step 1: 写失败测试**

```tsx
it('切到生词后拍照会带 targetVocabBookId', async () => {
  render(<Home />);
  await user.click(screen.getByRole('tab', { name: '生词' }));
  await selectImage(screen.getByTestId('upload-input'));
  expect(createImportTaskMock).toHaveBeenCalledWith(expect.objectContaining({
    kind: 'vocab',
    targetVocabBookId: book.id,
  }));
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/unit/home-unified-import.test.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现首页两层切换**

- 第一层 `SegmentedControl`：错题 / 生词 / 笔记，状态用 `useStoredChoice` 持久化。
- 第二层输入方式：question 沿用四种；vocab/note 第一版先只显示「拍照」（文字/文件/直接录入在 Task 9 接入）。
- 目标选择：question 显示错题本选择；vocab 显示生词本选择（默认第一本）；note 显示笔记类型（`NOTE_KINDS`，默认 classroom）与学科。
- `useUnifiedImport`：question 委托 `useQuestionImport`；vocab/note 复用 `prepareImage` + `renderRegions` + `createImportTask`，禁用多图与多区域。
- 从 URL 读取 `type` / `kind` / `input` 预选。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/unit/home-unified-import.test.tsx`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/page.tsx src/components/home src/lib/hooks src/lib/ui-preferences.ts src/__tests__/unit/home-unified-import.test.tsx
git commit -m "feat: 首页统一录入类型切换与拍照"
```

---

### Task 9: 首页文字、文件与直接录入

**Files:**
- Create: `src/components/home/import-text-zone.tsx`
- Create: `src/components/home/import-file-zone.tsx`
- Create: `src/lib/import/file-text.ts`
- Modify: `src/components/notes/note-editor.tsx`（新增可选 `initialContent`、`initialSubjectId`）
- Modify: `src/app/page.tsx`
- Modify: `src/lib/hooks/use-unified-import.ts`
- Test: `src/__tests__/unit/file-text.test.ts`、`src/__tests__/unit/home-import-zones.test.tsx`

**Interfaces:**
- Consumes: `POST /api/vocab/extract`（生词文字/文件）；`NoteEditor`（笔记文字/直接录入）；`VocabLookupSheet`（生词直接录入）
- Produces:
  - `export async function extractFileText(file: File): Promise<string>` 支持 txt/md/pdf/docx
  - `NoteEditor` 新增 `initialContent?: string`、`initialSubjectId?: string | null`
  - 生词文字/文件：本地提取 → `VocabExtractDialog` 预填候选
  - 笔记文字/文件/直接录入：`NoteEditor` 内嵌，文件解析后预填内容

- [ ] **Step 1: 写失败测试**

```ts
it('txt 与 md 直接返回正文', async () => {
  expect(await extractFileText(new File(['hello world'], 'a.txt', { type: 'text/plain' }))).toBe('hello world');
});

it('docx 返回纯文本', async () => {
  const text = await extractFileText(docxFixture);
  expect(text).toContain('第一章');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npx vitest run src/__tests__/unit/file-text.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现正文提取与区域**

- `file-text.ts`：txt/md 用 `File.text()`；pdf 用现有 `pdfjs-dist` 的 `getTextContent` 拼接；docx 复用现有解析器取纯文本；`.doc` 与扫描版 PDF 抛 `UNSUPPORTED_FILE_TEXT`。
- 生词文字：`POST /api/vocab/extract` → `VocabExtractDialog` 传入 `initialCandidates`。
- 生词文件：`extractFileText` → 同上。
- 生词直接录入：`VocabLookupSheet`。
- 笔记三种方式：内嵌 `NoteEditor`，文件解析结果填入初始内容。

- [ ] **Step 4: 运行测试**

Run: `npx vitest run src/__tests__/unit/file-text.test.ts src/__tests__/unit/home-import-zones.test.tsx`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/page.tsx src/components/home src/lib/import src/lib/hooks src/__tests__/unit
git commit -m "feat: 首页支持文字文件与直接录入生词笔记"
```

---

### Task 10: 删除 AsyncJob 与旧入口

**Files:**
- Delete: `src/lib/jobs/**`、`src/components/jobs/**`、`src/app/api/jobs/**`、`src/components/capture/image-capture-button.tsx`、`src/lib/hooks/use-image-capture.ts`
- Modify: `src/app/vocab/page.tsx`、`src/app/vocab/[bookId]/page.tsx`、`src/app/notes/page.tsx`
- Modify: `prisma/schema.prisma`（删除 `AsyncJob` 与 `User.asyncJobs`）
- Create: `prisma/migrations/<timestamp>_remove_async_job/migration.sql`
- Modify: `src/__tests__/integration/database-migrations.test.ts`（两处断言）
- Delete: `src/__tests__/unit/jobs.test.ts`、`src/__tests__/integration/jobs.test.ts`、`jobs-api.test.ts`、`jobs-definitions.test.ts`
- Modify: `e2e/vocab.spec.ts`、`e2e/notes.spec.ts`
- Test: `npx tsc --noEmit`

**Interfaces:**
- Consumes: 无
- Produces: 仓库中不再有 `AsyncJob` / `api/jobs` / `JobList` 引用

- [ ] **Step 1: 先删除使用点，运行类型检查确认失败**

删除三个页面中的 `ImageCaptureButton`、`JobList`、`fetchAsyncJob`、`markAsyncJobRead`、`openCandidates`、`jobRefreshKey`，然后：

Run: `npx tsc --noEmit`
Expected: 不再有 jobs 相关导入错误（如仍有，逐个清理）。

- [ ] **Step 2: 删除模块并移除 Prisma 模型**

删除文件、删除 `AsyncJob` 模型与 `User.asyncJobs` 关系，然后：

Run: `npx prisma migrate dev --name remove_async_job`
Expected: 生成 `DROP TABLE "AsyncJob"` 迁移。

- [ ] **Step 3: 更新测试**

删除 jobs 测试文件，修改 `database-migrations.test.ts` 两处 `AsyncJob` 断言，调整 e2e 从首页发起拍照。

- [ ] **Step 4: 运行检查**

Run: `npx tsc --noEmit && npm run lint && npx vitest run src/__tests__/integration/database-migrations.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/app/vocab src/app/notes src/lib/jobs src/components/jobs src/app/api/jobs \
  src/components/capture/image-capture-button.tsx src/lib/hooks/use-image-capture.ts \
  prisma/schema.prisma prisma/migrations src/__tests__ e2e
git commit -m "refactor: 删除 AsyncJob 与旧拍照入口"
```

---

### Task 11: 文案、文档与回归

**Files:**
- Modify: `src/lib/i18n/zh.ts`、`src/lib/i18n/en.ts`
- Modify: `doc/VOCAB_NOTES.md`、`doc/BACKGROUND_TASKS.md`、`doc/PROJECT_OVERVIEW.md`
- Modify: `README.md`、`README.en.md`（如提到入口）
- Test: `src/__tests__/unit/translations.test.ts`

**Interfaces:**
- Consumes: 所有 UI 新增文案
- Produces: 中英文 key 一致，文档不再描述 `AsyncJob`

- [ ] **Step 1: 写失败测试（文案一致性）**

Run: `npx vitest run src/__tests__/unit/translations.test.ts`
Expected: 新增 key 未同步时 FAIL。

- [ ] **Step 2: 补齐中英文文案**

新增：类型标签（错题/生词/笔记）、输入方式、目标选择、「选择生词」「编辑笔记」「未提取到生词，可重试」「查看生词本」；清理 jobs 相关 key。

- [ ] **Step 3: 更新文档**

删除 `AsyncJob` 描述，补充首页统一入口和任务类型说明。

- [ ] **Step 4: 全量回归**

Run: `npm run lint && npx tsc --noEmit && npm run test:unit && npm run test:integration`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/lib/i18n doc README.md README.en.md
git commit -m "docs: 更新统一录入文案与说明"
```
