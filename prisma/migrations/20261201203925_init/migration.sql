-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'EXPIRED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "GamePhase" AS ENUM ('BRIEFING', 'INTERROGATION', 'EVIDENCE_REVIEW', 'ACCUSATION', 'REVEAL', 'COMPLETED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "InteractionMode" AS ENUM ('TEXT', 'VOICE');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('USER', 'CHARACTER', 'SYSTEM');

-- CreateTable
CREATE TABLE "GameSession" (
    "id" UUID NOT NULL,
    "publicTokenHash" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "scenarioVersion" TEXT NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "phase" "GamePhase" NOT NULL DEFAULT 'BRIEFING',
    "mode" "InteractionMode" NOT NULL DEFAULT 'TEXT',
    "startedAt" TIMESTAMP(3),
    "deadlineAt" TIMESTAMP(3),
    "phaseStartedAt" TIMESTAMP(3),
    "phaseEndsAt" TIMESTAMP(3),
    "accusedSuspectId" TEXT,
    "isCorrect" BOOLEAN,
    "accusedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GameSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CharacterMemory" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "characterId" TEXT NOT NULL,
    "turnCount" INTEGER NOT NULL DEFAULT 0,
    "emotionalState" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currentStance" TEXT NOT NULL DEFAULT '',
    "recentSummary" TEXT NOT NULL DEFAULT '',
    "playerClaims" JSONB NOT NULL DEFAULT '[]',
    "presentedClueIds" JSONB NOT NULL DEFAULT '[]',
    "revealedSecretIds" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CharacterMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CharacterMessage" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "characterId" TEXT NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "interactionMode" "InteractionMode" NOT NULL DEFAULT 'TEXT',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CharacterMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionClue" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "clueId" TEXT NOT NULL,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceCharacterId" TEXT,
    "discoveryMethod" TEXT NOT NULL,

    CONSTRAINT "SessionClue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameEvent" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GameSession_publicTokenHash_key" ON "GameSession"("publicTokenHash");

-- CreateIndex
CREATE INDEX "GameSession_status_deadlineAt_idx" ON "GameSession"("status", "deadlineAt");

-- CreateIndex
CREATE INDEX "GameSession_createdAt_idx" ON "GameSession"("createdAt");

-- CreateIndex
CREATE INDEX "GameSession_ipHash_createdAt_idx" ON "GameSession"("ipHash", "createdAt");

-- CreateIndex
CREATE INDEX "CharacterMemory_sessionId_idx" ON "CharacterMemory"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "CharacterMemory_sessionId_characterId_key" ON "CharacterMemory"("sessionId", "characterId");

-- CreateIndex
CREATE INDEX "CharacterMessage_sessionId_characterId_createdAt_idx" ON "CharacterMessage"("sessionId", "characterId", "createdAt");

-- CreateIndex
CREATE INDEX "SessionClue_sessionId_discoveredAt_idx" ON "SessionClue"("sessionId", "discoveredAt");

-- CreateIndex
CREATE UNIQUE INDEX "SessionClue_sessionId_clueId_key" ON "SessionClue"("sessionId", "clueId");

-- CreateIndex
CREATE INDEX "GameEvent_sessionId_createdAt_idx" ON "GameEvent"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "CharacterMemory" ADD CONSTRAINT "CharacterMemory_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CharacterMessage" ADD CONSTRAINT "CharacterMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionClue" ADD CONSTRAINT "SessionClue_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
