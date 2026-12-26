CREATE TABLE "documents" (
  "id" UUID NOT NULL, "name" TEXT NOT NULL, "uploaded_at" BIGINT NOT NULL, "expires_at" BIGINT NOT NULL,
  "owner" TEXT, "status" TEXT DEFAULT 'ready', "ext" TEXT,
  CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "documents_owner_idx" ON "documents"("owner");
CREATE INDEX "documents_expires_at_idx" ON "documents"("expires_at");
