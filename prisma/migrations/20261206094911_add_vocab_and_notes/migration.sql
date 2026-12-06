-- CreateTable
CREATE TABLE "VocabBook" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'primary',
    "subjectKey" TEXT NOT NULL DEFAULT 'english',
    "gradeSemester" TEXT,
    "newPerDay" INTEGER NOT NULL DEFAULT 15,
    "desiredRetention" REAL NOT NULL DEFAULT 0.9,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabBook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabWord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lemma" TEXT NOT NULL,
    "surface" TEXT NOT NULL,
    "phonetic" TEXT,
    "pos" TEXT,
    "meaningZh" TEXT NOT NULL,
    "meaningEn" TEXT,
    "exampleEn" TEXT,
    "exampleZh" TEXT,
    "sourceErrorItemId" TEXT,
    "sourceText" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "isLeech" BOOLEAN NOT NULL DEFAULT false,
    "encounterCount" INTEGER NOT NULL DEFAULT 1,
    "dueAt" DATETIME,
    "stability" REAL,
    "difficulty" REAL,
    "elapsedDays" INTEGER NOT NULL DEFAULT 0,
    "scheduledDays" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "lastReviewedAt" DATETIME,
    "masteredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VocabWord_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "VocabBook" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabWord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabWord_sourceErrorItemId_fkey" FOREIGN KEY ("sourceErrorItemId") REFERENCES "ErrorItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "VocabReviewLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "wordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" TEXT NOT NULL,
    "reviewedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previousDueAt" DATETIME,
    "nextDueAt" DATETIME,
    "intervalDays" INTEGER,
    "stability" REAL,
    "difficulty" REAL,
    "elapsedDays" INTEGER,
    "scheduledDays" INTEGER,
    "state" TEXT,
    CONSTRAINT "VocabReviewLog_wordId_fkey" FOREIGN KEY ("wordId") REFERENCES "VocabWord" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VocabReviewLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "KnownWord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "lemma" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KnownWord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DictionaryEntry" (
    "word" TEXT NOT NULL PRIMARY KEY,
    "lemma" TEXT NOT NULL,
    "phonetic" TEXT,
    "translation" TEXT NOT NULL,
    "pos" TEXT,
    "tags" TEXT,
    "bnc" INTEGER,
    "frq" INTEGER,
    "exchange" TEXT,
    "isCore" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "DictionaryForm" (
    "form" TEXT NOT NULL PRIMARY KEY,
    "lemma" TEXT NOT NULL,
    "isCore" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "Note" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "subjectId" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'primary',
    "subjectKey" TEXT,
    "gradeSemester" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'classroom',
    "sourceType" TEXT,
    "sourceLabel" TEXT,
    "sourceDate" DATETIME,
    "sourceErrorItemId" TEXT,
    "title" TEXT NOT NULL DEFAULT '',
    "content" TEXT NOT NULL DEFAULT '',
    "ocrText" TEXT,
    "noteDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Note_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_sourceErrorItemId_fkey" FOREIGN KEY ("sourceErrorItemId") REFERENCES "ErrorItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "NoteImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "noteId" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "mimeType" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "order" INTEGER NOT NULL DEFAULT 0,
    "inline" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NoteImage_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_KnowledgeTagToVocabWord" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_KnowledgeTagToVocabWord_A_fkey" FOREIGN KEY ("A") REFERENCES "KnowledgeTag" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_KnowledgeTagToVocabWord_B_fkey" FOREIGN KEY ("B") REFERENCES "VocabWord" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_KnowledgeTagToNote" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_KnowledgeTagToNote_A_fkey" FOREIGN KEY ("A") REFERENCES "KnowledgeTag" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_KnowledgeTagToNote_B_fkey" FOREIGN KEY ("B") REFERENCES "Note" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "VocabBook_userId_createdAt_idx" ON "VocabBook"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "VocabBook_userId_name_key" ON "VocabBook"("userId", "name");

-- CreateIndex
CREATE INDEX "VocabWord_userId_dueAt_idx" ON "VocabWord"("userId", "dueAt");

-- CreateIndex
CREATE INDEX "VocabWord_bookId_status_idx" ON "VocabWord"("bookId", "status");

-- CreateIndex
CREATE INDEX "VocabWord_bookId_createdAt_idx" ON "VocabWord"("bookId", "createdAt");

-- CreateIndex
CREATE INDEX "VocabWord_sourceErrorItemId_idx" ON "VocabWord"("sourceErrorItemId");

-- CreateIndex
CREATE UNIQUE INDEX "VocabWord_bookId_lemma_key" ON "VocabWord"("bookId", "lemma");

-- CreateIndex
CREATE INDEX "VocabReviewLog_wordId_reviewedAt_idx" ON "VocabReviewLog"("wordId", "reviewedAt");

-- CreateIndex
CREATE INDEX "VocabReviewLog_userId_reviewedAt_idx" ON "VocabReviewLog"("userId", "reviewedAt");

-- CreateIndex
CREATE INDEX "KnownWord_userId_idx" ON "KnownWord"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "KnownWord_userId_lemma_key" ON "KnownWord"("userId", "lemma");

-- CreateIndex
CREATE INDEX "DictionaryEntry_lemma_idx" ON "DictionaryEntry"("lemma");

-- CreateIndex
CREATE INDEX "DictionaryEntry_isCore_frq_idx" ON "DictionaryEntry"("isCore", "frq");

-- CreateIndex
CREATE INDEX "DictionaryForm_lemma_idx" ON "DictionaryForm"("lemma");

-- CreateIndex
CREATE INDEX "DictionaryForm_isCore_idx" ON "DictionaryForm"("isCore");

-- CreateIndex
CREATE INDEX "Note_userId_noteDate_idx" ON "Note"("userId", "noteDate");

-- CreateIndex
CREATE INDEX "Note_userId_subjectKey_noteDate_idx" ON "Note"("userId", "subjectKey", "noteDate");

-- CreateIndex
CREATE INDEX "Note_userId_kind_noteDate_idx" ON "Note"("userId", "kind", "noteDate");

-- CreateIndex
CREATE INDEX "Note_userId_sourceType_noteDate_idx" ON "Note"("userId", "sourceType", "noteDate");

-- CreateIndex
CREATE INDEX "Note_sourceErrorItemId_idx" ON "Note"("sourceErrorItemId");

-- CreateIndex
CREATE INDEX "NoteImage_noteId_order_idx" ON "NoteImage"("noteId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "_KnowledgeTagToVocabWord_AB_unique" ON "_KnowledgeTagToVocabWord"("A", "B");

-- CreateIndex
CREATE INDEX "_KnowledgeTagToVocabWord_B_index" ON "_KnowledgeTagToVocabWord"("B");

-- CreateIndex
CREATE UNIQUE INDEX "_KnowledgeTagToNote_AB_unique" ON "_KnowledgeTagToNote"("A", "B");

-- CreateIndex
CREATE INDEX "_KnowledgeTagToNote_B_index" ON "_KnowledgeTagToNote"("B");
