// Sends the SMS and emails that are waiting, for as long as it runs. It has to run beside the app:
//
//   npm run sms
//
// Without SMS_PROVIDER and SMTP_HOST in .env it only pretends. See .env.example.
import "dotenv/config";
import { forgetOld } from "@/lib/auth/limits";
import { queueDated } from "@/lib/messages/occasions";
import { queueFollowUps } from "@/lib/messages/queue";
import { askDelivery, giveUpStuck, sendNext, sendNextEmail } from "@/lib/messages/sender";
import { emailSender, smsProvider } from "@/lib/messages/settings";
import { prisma } from "@/lib/prisma";

const PAUSE = 5_000;
const AUTOMATIC_EVERY = 60 * 60 * 1000;

const provider = smsProvider();
const mailer = emailSender();
let stopping = false;
// The message being sent is finished first.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void (stopping = true));

console.log(`Sending SMS through: ${provider.name}. Email: ${mailer.name}. Stop with Ctrl+C.`);
let automaticAt = 0;
while (!stopping) {
  try {
    await giveUpStuck();
    if (Date.now() >= automaticAt) {
      const queued = (await queueFollowUps()) + (await queueDated());
      if (queued > 0) console.log(`Automatic messages added: ${queued}`);
      await forgetOld();
      automaticAt = Date.now() + AUTOMATIC_EVERY;
    }
    while (!stopping) {
      const sms = await sendNext(provider);
      const email = stopping ? null : await sendNextEmail(mailer);
      if (!sms && !email) break;
      for (const [what, done] of [["SMS", sms], ["Email", email]] as const) {
        if (!done) continue;
        // Never a phone, an address, a name or a text.
        console.log(`${what} ${done.status.toLowerCase()}${"detail" in done && done.detail ? `. The account needs a look: ${done.detail}` : ""}`);
      }
    }
    await askDelivery(provider);
  } catch (error) {
    // Most likely the database is away for a moment. Only the kind of error: its text could hold a phone.
    console.error(`Trying again soon: ${(error as { code?: string }).code ?? (error as Error).name}`);
  }
  for (let waited = 0; waited < PAUSE && !stopping; waited += 250) await new Promise((r) => setTimeout(r, 250));
}
await prisma.$disconnect();
