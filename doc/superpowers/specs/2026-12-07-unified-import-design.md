# 统一录入：错题 / 生词 / 笔记

- 日期：2026-12-07
- 状态：待确认（已按工程审阅修订）
- 关联：`doc/PLAN_VOCAB_NOTES.md`（生词与笔记模块的原始设计）

## 1. 意图

错题、生词、笔记三个模块已经实现，但入口分散：

- 错题在首页拍照，走 `ImportTask` 异步识别 + 校对页；
- 生词要先进 `/vocab`，再点拍照，走 `AsyncJob`；
- 笔记要先进 `/notes` 或 `/notes/new`，再拍照，走 `AsyncJob`。

目标是让首页成为统一录入入口：顶部选择「错题 / 生词 / 笔记」，下方拍照、文字、文件、直接录入四种方式全部复用，需要 AI 的识别任务统一进 `ImportTask`，任务列表统一展示。三种类型只在「识别之后怎么处理、写哪张表」上分流。

## 2. 现状

| | 错题 | 生词 | 笔记 |
| --- | --- | --- | --- |
| 任务表 | `ImportTask` + `ImportBatch` | `AsyncJob` | `AsyncJob` |
| 任务类型 | 无 `kind`，专用于错题 | `vocab.extract` | `note.ocr` |
| 任务列表 | 顶栏「识别任务」+ `/import-tasks` | `/vocab` 与 `/vocab/[bookId]` 内嵌 `JobList` | `/notes` 内嵌 `JobList` |
| 完成后 | 校对页确认入库 | 返回候选词，弹窗勾选 | 直接建笔记，跳编辑页 |
| 入口 | 首页 | `/vocab` 拍照按钮 | `/notes` 拍照按钮 |

`AsyncJob` 是二次开发新增，目前只有 `vocab.extract`、`note.ocr` 两个 kind，没有其他使用点。

## 3. 目标与非目标

### 目标

1. 首页第一层选择类型（错题 / 生词 / 笔记），第二层选择输入方式。
2. 四种输入方式对三种类型都可用，行为按第 7 节矩阵。
3. 需要 AI 的异步任务全部进 `ImportTask`，任务列表 `/import-tasks` 与顶栏入口统一展示三种任务。
4. 删除 `AsyncJob` 表及相关代码。
5. 现有错题链路（校对页、批次、自动入库）不受影响。

### 非目标

- 不给生词/笔记做多题批次（`ImportBatch` 仍只服务错题）。
- 不做跨账号共享。
- 不改变错题校对页的现有交互。
- 不迁移 `AsyncJob` 历史数据（任务数据是临时的，直接丢弃）。
- 不做扫描版 PDF 的正文提取（无文本层时提示用户改用拍照）。

## 4. 方案

| 方案 | 说明 | 结论 |
| --- | --- | --- |
| A. 界面统一、底层两套 | 保留 `AsyncJob` | 不采用，用户要求删表 |
| B. 生词/笔记接入 `ImportTask` | `ImportTask` 加 `kind` | **采用** |
| C. 全部合并到通用任务表 | 重写错题校对与批次 | 成本与风险过高 |

## 5. 数据模型

### 5.1 `ImportTask` 新增字段

```prisma
model ImportTask {
  // ...现有字段
  kind       String  @default("question") // question | vocab | note
  /* 各 type 的目标参数 */
  targetVocabBookId String? // vocab：目标生词本
  noteKind   String? // note：六类笔记类型之一
  /* 结果 */
  entityType String? // note | vocabBook
  entityId   String?
  link       String? // 结果页链接，如 /notes/<id>?edit=1
}
```

字段语义按 `kind` 区分：

| 字段 | question | vocab | note |
| --- | --- | --- | --- |
| `subjectId` | 识别参考错题本（现有） | 不使用 | 不使用 |
| `targetSubjectId` | 目标错题本（现有） | 不使用 | 笔记的学科（`Subject.id`） |
| `targetVocabBookId` | 不使用 | 目标生词本 | 不使用 |
| `noteKind` | 不使用 | 不使用 | 笔记类型 |
| `errorItemId` | 入库后指向错题 | 不使用 | 不使用 |
| `entityType/entityId` | 不使用 | `vocabBook` / bookId | `note` / noteId |
| `link` | 不使用 | `/vocab/<bookId>` | `/notes/<id>?edit=1` |

`ownsNotebook()` 校验只对 `kind=question` 生效；生词校验 `targetVocabBookId` 属于当前用户；笔记校验 `targetSubjectId` 是当前用户可见的学科。

### 5.2 结果解析

现有 `parseResult()` 固定按 `ParsedQuestion` 解析，必须改成按 kind 分派：

```ts
type TaskResult =
  | { kind: "question"; data: ParsedQuestion }
  | { kind: "vocab"; data: { candidates: VocabCandidate[]; textLength: number } }
  | { kind: "note"; data: { noteId: string; title: string; text: string; summary: string; tags: string[]; ocrFailed?: boolean } };
```

同步修改所有读取点：

- `summarySelect` 增加 `kind/entityType/entityId/link/targetVocabBookId/noteKind`。
- `toSummary()`：`hasResult`、`excerpt` 按 kind 规则：
  - question：题干前 80 字
  - vocab：`提取到 N 个生词`
  - note：笔记标题或 OCR 首行
- `toDetail()`：返回 kind 与对应 result。
- `executeTask()` / `retryImportTask()`：用 `parseTaskResult` 替代 `parseResult`。
- `ImportTaskSummary/Detail` 类型同步。

### 5.3 删除 `AsyncJob`

迁移：`DROP TABLE "AsyncJob";`，同时删除 `User.asyncJobs AsyncJob[]` 关系。

删除文件：

```
src/lib/jobs/**
src/components/jobs/**
src/app/api/jobs/**
src/components/capture/image-capture-button.tsx
src/lib/hooks/use-image-capture.ts
```

删除/改写测试：

- 删除 `src/__tests__/unit/jobs.test.ts`、`src/__tests__/integration/jobs.test.ts`、`jobs-api.test.ts`、`jobs-definitions.test.ts`。
- `src/__tests__/integration/database-migrations.test.ts` 移除 `AsyncJob` 断言（第 114、205 行附近两处）。
- `e2e/vocab.spec.ts`、`e2e/notes.spec.ts` 改为从首页发起拍照。

### 5.4 迁移

```
npx prisma migrate dev --name unify_import_task_kinds
```

- 新字段均可空或有默认值，兼容 `PRESERVE_EXISTING_DATA=true`。
- 删表只影响二开新增的临时任务数据。
- 备份导出不包含 `ImportTask`（现有导出为 `importTasks: []`），无需改 `BACKUP_VERSION`。

## 6. 任务状态机与执行分派

| kind | 创建 mode | 识别中 | 完成后 | 列表按钮 | 终态 |
| --- | --- | --- | --- | --- | --- |
| question | 现有规则（auto/review） | analyzing | review 或 saved | 继续校对 | saved |
| vocab | 强制 review | analyzing | review（待勾选） | 选择生词 | saved |
| note | 强制 auto | analyzing | saved（已建笔记） | 编辑笔记 | saved |

- `mode` 由创建时按 kind 覆盖，不受账号「导入前人工确认」影响（question 除外）。
- `executeTask` 开头按 kind 分派：

```ts
async function executeTask(id) {
  const task = await load(id);
  if (task.kind === "vocab") return executeVocabTask(task);
  if (task.kind === "note") return executeNoteTask(task);
  // question：现有逻辑，不进入 vocab/note 分支
}
```

- `vocab` / `note` 永不进入错题的 `saving` / `saveTask` 分支。
- 完成时统一写 `finishedAt`。
- `readAt`：用户打开详情或点击任务按钮时写入。
- 图片清理规则三种 kind 一致：**`saved` 时清空 `imageData`**（图片已落到错题 / 生词本 / 笔记）；`review`、`failed` 保留原图，供校对和重试。错题现有 `saveTask` 已经是这个行为，生词/笔记补齐即可。
- `import-cleanup` 的 7 天保留策略对三种 kind 一致。

### 6.1 生词任务执行

```
createImportTask(kind=vocab)
  → 校验 targetVocabBookId
  → consumeAiQuota(user, 'vocab')
  → status=analyzing

executeVocabTask
  → ai.recognizeText({ imageBase64, mimeType })   // 仅拍照任务
  → extractCandidates(userId, { kind: "text", text: recognized.text }, { bookId })
  → result = { candidates, textLength }
  → status=review, finishedAt=now
```

### 6.2 笔记任务执行

```
createImportTask(kind=note)
  → 校验 targetSubjectId（可空）
  → consumeAiQuota(user, 'note')
  → status=analyzing

executeNoteTask
  → 已有 entityId？updateNote(existing) : createNote(...)
  → ai.analyzeNote({ imageBase64, mimeType, subject })
  → 成功：更新/创建笔记，写 entityType=note/entityId/link
  → 失败：若无笔记，先用原图建空笔记，status=failed，error=OCR_FAILED:...
  → 成功时 status=saved, finishedAt=now, imageData=''
```

重试规则：`retryImportTask` 对 `kind=note` 先读 `entityId`，存在则复用该笔记，避免重复创建。

### 6.3 生词候选提交

`POST /api/import-tasks/[id]/vocab`：

1. 校验任务属于当前用户、`kind=vocab`、`status=review`。
2. 用状态抢占（`updateMany where status=review → status=saving`）防重复提交。
3. 调用 `bulkAddWords(userId, bookId, candidates)`（已存在于 `src/lib/vocab/service.ts`，按 lemma 去重，已存在则增加 `encounterCount`）。
4. 成功：`status=saved`、`entityType=vocabBook`、`entityId=bookId`、`imageData=null`、`finishedAt=now`。
5. 失败：回滚为 `review`，返回错误。

### 6.4 幂等与事务

- 笔记：先写 `entityId` 再更新任务状态；重试复用 `entityId`。
- 生词：状态抢占 + `bulkAddWords` 的 lemma 唯一约束保证重复提交不产生重复词。
- 任务状态更新与结果写入尽量在同一事务内完成；跨表操作（Note/VocabWord）失败时任务回退到可重试状态。

## 7. 输入方式矩阵

| 输入 | 错题 | 生词 | 笔记 |
| --- | --- | --- | --- |
| 拍照 | 识别题目 → `ImportTask(question)` | OCR → 候选 → `ImportTask(vocab)` | OCR → 建笔记 → `ImportTask(note)` |
| 文字 | AI 解题（现有同步流程，不建任务） | 粘贴英文 → **本地即时** `POST /api/vocab/extract` → 候选弹窗（不建任务、不耗 AI） | 首页内嵌笔记编辑器，直接保存（不建任务） |
| 文件 | 题库文件导入（现有） | 浏览器解析 txt/md/pdf 为正文 → 同上本地提取 | 浏览器解析 txt/md/docx 为正文 → 填入首页编辑器，确认后保存 |
| 直接录入 | 错题表单（现有） | 单词查词 → 加入生词本（不建任务） | 同「文字」，同一个编辑器 |

关键规则：

- **只有需要 AI 的图片识别进 `ImportTask`。** 生词的文字/文件提取完全本地（`extractCandidates` 只查本地词典），不建任务、不消耗 AI 额度、不需要 AI 数据授权。
- 笔记的文字/文件/直接录入都是「先在编辑器里落内容，用户点保存」，不经过异步任务。
- 错题文字解题维持现有同步流程，避免改变既有行为。

### 7.1 文件解析

文件在**浏览器端**解析成正文，再走对应路径（现有题库解析器均为浏览器端）：

| 格式 | 生词 | 笔记 |
| --- | --- | --- |
| `.txt` / `.md` | 直接读文本 | 直接读文本 |
| `.pdf`（有文本层） | 复用 `pdfjs-dist` 的 `getTextContent` 提取正文 | 同左 |
| `.pdf`（扫描版） | 提示「无文本层，请拍照识别」 | 同左 |
| `.docx` | 复用现有 docx 解析提取纯文本 | 同左 |
| `.doc` / 其他 | 提示不支持 | 提示不支持 |

新增一个轻量函数 `src/lib/import/file-text.ts`：输入文件，输出纯文本；只做正文提取，不复用题库结构化解析。

## 8. 首页结构

```
┌ 首页 ─────────────────────────────┐
│ Hero 统计（错题本 / 错题 / 今日复习）│
│ 今日任务 | 快速记录                │
│ 最近笔记                           │
│                                    │
│ [错题] [生词] [笔记]               │ ← 第一层：类型
│                                    │
│ [拍照] [文字] [文件] [直接录入]     │ ← 第二层：输入方式
│                                    │
│ 目标选择：                          │
│   错题 → 目标错题本                │
│   生词 → 目标生词本（默认第一个）  │
│   笔记 → 笔记类型（默认课堂）+ 学科 │
│                                    │
│ 拍照区 / 文字区 / 文件区 / 录入区   │
└────────────────────────────────────┘
```

- 类型切换保留每种类型上次使用的输入方式（`useStoredChoice`）。
- 类型、输入方式、目标都写入 URL 查询参数，便于跳转预选。
- `QuickCapture` 改为切换类型并滚动到录入区，不再跳转 `/vocab` 或 `/notes`。

## 9. API 变更

### 9.1 `POST /api/import-tasks`

请求增加 `kind`（默认 `"question"`），按 kind 使用不同 schema：

| kind | 必填 | 可选 | 说明 |
| --- | --- | --- | --- |
| question | `imageBase64` | `language`、`subjectId`、`targetSubjectId`、`source` | 现有 `createImportTaskSchema` |
| vocab | `imageBase64` | `language`、`targetVocabBookId` | 仅拍照任务；文字/文件不走这里 |
| note | `imageBase64` | `language`、`noteKind`、`targetSubjectId` | 拍照任务 |

- 幂等键沿用 `clientRequestId`。
- 额度：question 沿用现有规则；vocab 记 `vocab`；note 记 `note`。**创建时预占，失败不自动退还。**

### 9.2 新增/修改接口

| 接口 | 变更 |
| --- | --- |
| `POST /api/import-tasks/[id]/vocab` | 新增：提交候选词，写生词本并置 `saved` |
| `POST /api/import-tasks/[id]/confirm` | 仅 `kind=question` |
| `GET /api/import-tasks` | 返回 `kind/entityType/entityId/link/targetVocabBookId/noteKind` |
| `GET /api/import-tasks/[id]` | 返回 kind 与对应 result |
| `POST /api/vocab/extract` | 已有，生词文字/文件使用；不建立任务 |
| 删除 `/api/jobs/**` | 随 `AsyncJob` 移除 |

### 9.3 服务端调用（与现有签名一致）

```ts
// 生词
extractCandidates(userId, { kind: "text", text }, { bookId })
bulkAddWords(userId, bookId, candidates)

// 笔记
createNote(userId, sessionUserId, input)
updateNote(userId, noteId, input)

// AI
ai.recognizeText({ imageBase64, mimeType, language })
ai.analyzeNote({ imageBase64, mimeType, language, subject })
```

- `mimeType` 从 `imageData` 的 data URL 中解析。
- 笔记任务的 `sessionUserId` 取任务归属用户（当前管理员 view-as 场景沿用现有约定）。

## 10. 页面与组件

### 10.1 校对页 `/import-tasks/[id]`

按 `kind` 渲染：

- `question`：现有 `CorrectionEditor`、`ReviewQueueNav`、`useQuestionSaver`、错题本加载全部保持。
- `vocab`：候选词勾选（从 `vocab-extract-dialog` 抽出 `vocab-candidate-list`），提交后调用 6.3 的接口；不加载错题本、不显示题目图片校对。
- `note`：显示笔记标题、OCR 摘要、图片预览和「编辑笔记」按钮（跳 `task.link`）；不留在校对页编辑。

连续校对队列只包含 `kind=question`。

### 10.2 任务列表 `/import-tasks` 与卡片

- 卡片增加类型标签与图标：错题 / 生词 / 笔记。
- 按 kind 渲染动作，不再只用 `errorItemId` 判断：
  - `question`：现有「继续校对 / 查看错题」，`saved && !errorItemId` 才显示「错题已删除」。
  - `vocab`：`review` → 「选择生词」进详情；`saved` → 「查看生词本」跳 `task.link`。
  - `note`：`saved` → 「编辑笔记」跳 `task.link`；`failed` → 「重试」。
- 顶栏 `ImportTasksIndicator` 统计所有 kind 的进行中与未读数。

### 10.3 生词页 `/vocab` 与 `/vocab/[bookId]`

- 两个页面都移除 `ImageCaptureButton`、`JobList`、`fetchAsyncJob`、`markAsyncJobRead`、`openCandidates`、`jobRefreshKey`。
- 保留生词本管理、词表、复习、打印。
- 保留「提取生词」对话框（手动粘贴文本）。
- 拍照入口由首页承担。

### 10.4 笔记页 `/notes`

- 移除 `ImageCaptureButton`、`JobList` 和 OCR 任务按钮。
- 保留「新建笔记」、列表、搜索。
- 拍照入口由首页承担。

### 10.5 首页组件

- 新增 `src/components/home/import-type-switch.tsx`（第一层）。
- 新增 `src/components/home/import-input-switch.tsx`（第二层）。
- 新增 `src/lib/hooks/use-unified-import.ts`：
  - `question`：复用现有 `useQuestionImport`。
  - `vocab` / `note`：单图、单区域、不允许多图、不允许多段、不显示题目来源、不创建 `ImportBatch`。
- 拍照区复用 `UploadZone` / `ImageCropper`，但 `vocab`/`note` 关闭多图、多区域和自动分题。
- 文字/文件/直接录入区按第 7 节矩阵渲染对应组件。

### 10.6 文案

同步修改 `src/lib/i18n/zh.ts`、`en.ts`：

- 新增：类型标签（错题/生词/笔记）、输入方式、目标选择、「选择生词」「编辑笔记」「未提取到生词」「查看生词本」。
- 删除/保留：`jobs` 相关 key 按实际引用清理，中英文 key 必须一致（`translations.test.ts` 校验）。

## 11. 配额与 AI

- `quotaKindOf` 按 `kind` 返回：
  - question → `analyze` / `reanswer`（现有规则）
  - vocab → `vocab`
  - note → `note`
- 创建任务时预占额度，识别或保存失败**不自动退还**（现有行为）。
- 生词文字/文件提取、笔记编辑器、手动查词都不经过 AI，不消耗额度、不需要 AI 数据授权。

## 12. 测试

单元：

- `parseTaskResult` 三种 kind 与 `excerpt/hasResult`。
- `ImportTask` kind 创建与状态流转。
- 生词候选提交的去重与 `encounterCount`。
- 笔记任务重试复用 `entityId`。
- 首页类型/输入方式持久化。
- 文件正文提取 `file-text.ts`。

集成：

- `POST /api/import-tasks` 三种 kind（含校验与额度）。
- 生词任务 → 候选 → 提交 → 生词本词数增加。
- 生词任务重复提交不重复加词。
- 笔记任务 → 自动建笔记 → 链接可访问；OCR 失败仍建空笔记。
- 笔记任务重试不产生重复笔记。
- 错题任务回归（校对、自动入库、批次）。
- 删除 `AsyncJob` 后无残留引用（tsc/lint）。
- 备份导出/导入不受影响。
- `database-migrations.test.ts` 两处 `AsyncJob` 断言已移除。

E2E：

- 首页拍照三种类型各一次。
- 任务列表统一展示、按钮跳转正确。
- 生词勾选入本、笔记编辑页打开。

## 13. 分阶段提交

1. `feat: 为识别任务增加类型与结果链接`（Prisma + 类型 + result 分派）
2. `feat: 生词与笔记接入识别任务`（执行分支 + 校对页 + 候选提交接口）
3. `feat: 首页统一录入入口`（类型/输入方式切换 + 拍照）
4. `feat: 首页支持文字与文件导入生词笔记`
5. `feat: 统一识别任务列表`（卡片/队列/顶栏）
6. `refactor: 删除 AsyncJob 与旧拍照入口`
7. `test: 统一录入测试`
8. `docs: 更新统一录入说明`

每个提交独立通过 lint、unit、integration。

## 14. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 删除 `AsyncJob` 遗漏引用 | 构建失败 | 先删使用点再删表；tsc/lint 兜底；覆盖 `/vocab/[bookId]` |
| 错题链路回归 | 现有功能损坏 | 校对页与批次不改；补回归测试 |
| `parseResult` 硬编码 | 生词/笔记结果读不出 | 统一改为 `parseTaskResult` 并覆盖所有读取点 |
| 生词任务候选为空 | 用户看不到结果 | 任务标 `review` 并提示「未提取到生词」，可重试 |
| 笔记 OCR 失败 | 笔记为空 | 保留图片建空笔记，跳编辑页 |
| 笔记重试重复建 Note | 数据重复 | 先写 `entityId`，重试复用 |
| 首页复杂度上升 | 移动端拥挤 | 类型与输入方式分两行；目标选择按类型显示 |
| 文件解析格式多 | 工作量 | 浏览器端提取正文；扫描版 PDF 与 `.doc` 明确提示不支持 |

## 15. 已按默认写入的判断

- 生词/笔记第一版不做多题批次。
- 笔记「文字」与「直接录入」共用同一个编辑器。
- 笔记任务完成后直接建笔记，不进入校对。
- 所有 kind 到 `saved` 后清空 `imageData`（错题已有此行为，生词/笔记补齐）。
- 生词文字/文件提取本地完成，不建任务、不计 AI 额度。
- 连续校对队列只包含错题任务。

## 16. 文档同步

删除或更新以下文档中关于 `AsyncJob` 与旧拍照入口的描述：

- `doc/BACKGROUND_TASKS.md`
- `doc/VOCAB_NOTES.md`
- `doc/PROJECT_OVERVIEW.md`
- `README.md` / `README.en.md`（如提到入口）
