-- CreateTable
CREATE TABLE "AsyncJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "payload" TEXT NOT NULL,
    "result" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "link" TEXT,
    "progressDone" INTEGER NOT NULL DEFAULT 0,
    "progressTotal" INTEGER,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "clientRequestId" TEXT,
    "dedupeKey" TEXT,
    "runnerId" TEXT,
    "heartbeatAt" DATETIME,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AsyncJob_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AsyncJob_userId_status_createdAt_idx" ON "AsyncJob"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "AsyncJob_userId_kind_createdAt_idx" ON "AsyncJob"("userId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "AsyncJob_entityType_entityId_idx" ON "AsyncJob"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "AsyncJob_userId_clientRequestId_key" ON "AsyncJob"("userId", "clientRequestId");
