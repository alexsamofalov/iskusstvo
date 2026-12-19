-- Every upload table names its stored file "file" (document_uploads already does), so one
-- import pipeline can serve them all. Rows and keys are kept.
ALTER TABLE "audio_uploads" RENAME COLUMN "audio" TO "file";
