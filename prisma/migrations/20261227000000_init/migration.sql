-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'USER');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('MOVIE', 'TV');

-- CreateEnum
CREATE TYPE "AnimeLevel" AS ENUM ('DEFINITELY', 'LIKELY', 'POSSIBLY', 'NOT');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('PENDING', 'APPROVED', 'SENT', 'MONITORED', 'SEARCHING', 'DOWNLOADING', 'AVAILABLE', 'FAILED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "Instance" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL DEFAULT '',
    "apiKeyEnc" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultProfileId" INTEGER,
    "rootFolder" TEXT,
    "languageProfileId" INTEGER,
    "monitored" BOOLEAN NOT NULL DEFAULT true,
    "searchOnAdd" BOOLEAN NOT NULL DEFAULT true,
    "minimumAvailability" TEXT NOT NULL DEFAULT 'released',
    "profile2160" INTEGER,
    "profile1080" INTEGER,
    "profile720" INTEGER,
    "version" TEXT,
    "lastOkAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),
    "queue" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Instance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Media" (
    "id" TEXT NOT NULL,
    "type" "MediaType" NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "tvdbId" INTEGER,
    "imdbId" TEXT,
    "title" TEXT NOT NULL,
    "year" INTEGER,
    "summary" JSONB NOT NULL,
    "details" JSONB,
    "detailsAt" TIMESTAMP(3),
    "animeLevel" "AnimeLevel",
    "animeScore" INTEGER,
    "animeSignals" JSONB,
    "animeFull" BOOLEAN NOT NULL DEFAULT false,
    "animeOverride" BOOLEAN,
    "overrideReason" TEXT,
    "aiEstimate" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaTitle" (
    "mediaId" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,

    CONSTRAINT "MediaTitle_pkey" PRIMARY KEY ("mediaId","normalized")
);

-- CreateTable
CREATE TABLE "SourceSpec" (
    "mediaId" TEXT NOT NULL,
    "native4k" BOOLEAN,
    "masterNote" TEXT,
    "hdrFormats" TEXT[],
    "sourceUrl" TEXT,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SourceSpec_pkey" PRIMARY KEY ("mediaId")
);

-- CreateTable
CREATE TABLE "LibraryItem" (
    "instanceId" TEXT NOT NULL,
    "arrId" INTEGER NOT NULL,
    "type" "MediaType" NOT NULL,
    "tmdbId" INTEGER,
    "tvdbId" INTEGER,
    "imdbId" TEXT,
    "title" TEXT NOT NULL,
    "year" INTEGER,
    "poster" TEXT,
    "monitored" BOOLEAN NOT NULL,
    "hasFile" BOOLEAN NOT NULL,
    "percent" INTEGER NOT NULL DEFAULT 0,
    "sizeOnDisk" BIGINT NOT NULL DEFAULT 0,
    "quality" TEXT,
    "resolution" INTEGER,
    "hdr" TEXT,
    "addedAt" TIMESTAMP(3),
    "lastSeenSync" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryItem_pkey" PRIMARY KEY ("instanceId","arrId")
);

-- CreateTable
CREATE TABLE "Request" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL,
    "anime" BOOLEAN NOT NULL,
    "routeReason" TEXT NOT NULL,
    "routeOverridden" BOOLEAN NOT NULL DEFAULT false,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "instanceId" TEXT NOT NULL,
    "resolution" INTEGER NOT NULL,
    "qualityReason" TEXT NOT NULL,
    "qualityProfileId" INTEGER,
    "profileName" TEXT,
    "rootFolder" TEXT,
    "seasons" INTEGER[],
    "arrId" INTEGER,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "requestedById" TEXT,
    "decidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationChannel" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "configEnc" TEXT,
    "events" TEXT[],
    "lastOkAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastErrorAt" TIMESTAMP(3),

    CONSTRAINT "NotificationChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImdbRating" (
    "imdbId" TEXT NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "votes" INTEGER NOT NULL,

    CONSTRAINT "ImdbRating_pkey" PRIMARY KEY ("imdbId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Media_type_tmdbId_idx" ON "Media"("type", "tmdbId");

-- CreateIndex
CREATE INDEX "Media_type_tvdbId_idx" ON "Media"("type", "tvdbId");

-- CreateIndex
CREATE INDEX "LibraryItem_type_tmdbId_idx" ON "LibraryItem"("type", "tmdbId");

-- CreateIndex
CREATE INDEX "LibraryItem_type_tvdbId_idx" ON "LibraryItem"("type", "tvdbId");

-- CreateIndex
CREATE INDEX "LibraryItem_hasFile_addedAt_idx" ON "LibraryItem"("hasFile", "addedAt");

-- CreateIndex
CREATE INDEX "Request_status_createdAt_idx" ON "Request"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Request_requestedById_idx" ON "Request"("requestedById");

-- CreateIndex
CREATE INDEX "RequestEvent_requestId_createdAt_idx" ON "RequestEvent"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaTitle" ADD CONSTRAINT "MediaTitle_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceSpec" ADD CONSTRAINT "SourceSpec_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryItem" ADD CONSTRAINT "LibraryItem_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "Instance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Request" ADD CONSTRAINT "Request_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestEvent" ADD CONSTRAINT "RequestEvent_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "Request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Fuzzy, typo-tolerant title search
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "MediaTitle_normalized_trgm_idx" ON "MediaTitle" USING gin (normalized gin_trgm_ops);

-- At most one active request per title, enforced by the database even under concurrency
CREATE UNIQUE INDEX "Request_one_active_per_media" ON "Request" ("mediaId")
  WHERE status IN ('PENDING', 'APPROVED', 'SENT', 'MONITORED', 'SEARCHING', 'DOWNLOADING');
