-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ImportTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "clientRequestId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'question',
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'analyzing',
    "language" TEXT NOT NULL DEFAULT 'zh',
    "subjectId" TEXT,
    "targetSubjectId" TEXT,
    "targetVocabBookId" TEXT,
    "noteKind" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "link" TEXT,
    "paperLevel" TEXT,
    "imageData" TEXT NOT NULL,
    "source" TEXT,
    "imageInfo" TEXT,
    "result" TEXT,
    "errorItemId" TEXT,
    "batchId" TEXT,
    "batchItemKey" TEXT,
    "inputText" TEXT,
    "duplicate" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "timings" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "runnerId" TEXT,
    "heartbeatAt" DATETIME,
    "readAt" DATETIME,
    "finishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ImportTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ImportTask_errorItemId_fkey" FOREIGN KEY ("errorItemId") REFERENCES "ErrorItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ImportTask_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ImportTask" ("attempts", "batchId", "batchItemKey", "clientRequestId", "createdAt", "duplicate", "error", "errorItemId", "finishedAt", "heartbeatAt", "id", "imageData", "imageInfo", "inputText", "language", "mode", "paperLevel", "readAt", "result", "runnerId", "source", "status", "subjectId", "targetSubjectId", "timings", "updatedAt", "userId") SELECT "attempts", "batchId", "batchItemKey", "clientRequestId", "createdAt", "duplicate", "error", "errorItemId", "finishedAt", "heartbeatAt", "id", "imageData", "imageInfo", "inputText", "language", "mode", "paperLevel", "readAt", "result", "runnerId", "source", "status", "subjectId", "targetSubjectId", "timings", "updatedAt", "userId" FROM "ImportTask";
DROP TABLE "ImportTask";
ALTER TABLE "new_ImportTask" RENAME TO "ImportTask";
CREATE INDEX "ImportTask_userId_status_idx" ON "ImportTask"("userId", "status");
CREATE INDEX "ImportTask_errorItemId_idx" ON "ImportTask"("errorItemId");
CREATE INDEX "ImportTask_batchId_idx" ON "ImportTask"("batchId");
CREATE UNIQUE INDEX "ImportTask_userId_clientRequestId_key" ON "ImportTask"("userId", "clientRequestId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
