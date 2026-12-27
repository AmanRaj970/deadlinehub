-- CreateTable
CREATE TABLE "notification_reads" (
    "membership_id" UUID NOT NULL,
    "event_key" VARCHAR(120) NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_reads_pkey" PRIMARY KEY ("membership_id","event_key")
);

-- AddForeignKey
ALTER TABLE "notification_reads" ADD CONSTRAINT "notification_reads_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

