-- an encrypted value is much longer than 4 characters
ALTER TABLE "Order" ALTER COLUMN "cardLast4" SET DATA TYPE TEXT;
