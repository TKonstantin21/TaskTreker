-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Issue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'TASK',
    "status" TEXT NOT NULL DEFAULT 'BACKLOG',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "position" REAL NOT NULL DEFAULT 1000,
    "estimateMin" INTEGER,
    "dueDate" DATETIME,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "sprintId" TEXT,
    "recurringRuleId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Issue_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Issue_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Issue_recurringRuleId_fkey" FOREIGN KEY ("recurringRuleId") REFERENCES "RecurringRule" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Issue" ("completedAt", "createdAt", "description", "dueDate", "estimateMin", "id", "key", "number", "position", "priority", "projectId", "sprintId", "startedAt", "status", "title", "type", "updatedAt") SELECT "completedAt", "createdAt", "description", "dueDate", "estimateMin", "id", "key", "number", "position", "priority", "projectId", "sprintId", "startedAt", "status", "title", "type", "updatedAt" FROM "Issue";
DROP TABLE "Issue";
ALTER TABLE "new_Issue" RENAME TO "Issue";
CREATE UNIQUE INDEX "Issue_key_key" ON "Issue"("key");
CREATE INDEX "Issue_status_idx" ON "Issue"("status");
CREATE INDEX "Issue_projectId_position_idx" ON "Issue"("projectId", "position");
CREATE INDEX "Issue_projectId_sprintId_idx" ON "Issue"("projectId", "sprintId");
CREATE INDEX "Issue_dueDate_idx" ON "Issue"("dueDate");
CREATE UNIQUE INDEX "Issue_projectId_number_key" ON "Issue"("projectId", "number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
