-- A chat a member opened in their own WhatsApp is kept as a message too.
ALTER TYPE "MessageChannel" ADD VALUE 'WHATSAPP';

-- It uses no SMS. The new value can't be named here: it was added just now.
ALTER TABLE "Message" DROP CONSTRAINT "Message_parts_check";
ALTER TABLE "Message" ADD CONSTRAINT "Message_parts_check" CHECK ("parts" > 0 OR ("parts" = 0 AND "channel" <> 'SMS'));
