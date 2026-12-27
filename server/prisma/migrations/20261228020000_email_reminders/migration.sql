-- AlterTable
ALTER TABLE "users" ADD COLUMN     "email_day" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "email_hour" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "reminder_deliveries" (
    "user_id" UUID NOT NULL,
    "deadline_id" UUID NOT NULL,
    "due_date" TIMESTAMPTZ(3) NOT NULL,
    "hours" INTEGER NOT NULL,
    "channel" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "retry_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reminder_deliveries_pkey" PRIMARY KEY ("user_id","deadline_id","due_date","hours","channel")
);

-- AddForeignKey
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_deliveries" ADD CONSTRAINT "reminder_deliveries_deadline_id_fkey" FOREIGN KEY ("deadline_id") REFERENCES "deadlines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

