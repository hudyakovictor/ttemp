-- AlterTable
ALTER TABLE "Model" ADD COLUMN     "image" TEXT,
ADD COLUMN     "isOnline" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "roomTitle" TEXT,
ADD COLUMN     "viewers" INTEGER NOT NULL DEFAULT 0;
