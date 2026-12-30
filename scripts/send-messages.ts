// Sends the SMS that are waiting, for as long as it runs. It has to run beside the app:
//
//   npm run sms
//
// Without SMS_PROVIDER in .env it only pretends. See .env.example.
import "dotenv/config";
import { queueFollowUps } from "@/lib/messages/reminders";
import { askDelivery, giveUpStuck, sendNext } from "@/lib/messages/sender";
import { smsProvider } from "@/lib/messages/settings";
import { prisma } from "@/lib/prisma";

const PAUSE = 5_000;
const FOLLOW_UPS_EVERY = 60 * 60 * 1000;

const provider = smsProvider();
let stopping = false;
// The SMS being sent is finished first.
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void (stopping = true));

console.log(`Sending SMS through: ${provider.name}. Stop with Ctrl+C.`);
let followUpsAt = 0;
while (!stopping) {
  try {
    await giveUpStuck();
    if (Date.now() >= followUpsAt) {
      const queued = await queueFollowUps();
      if (queued > 0) console.log(`Follow-ups added: ${queued}`);
      followUpsAt = Date.now() + FOLLOW_UPS_EVERY;
    }
    while (!stopping) {
      const done = await sendNext(provider);
      if (!done) break;
      // Never a phone, a name or a text.
      console.log(`SMS ${done.status.toLowerCase()}${"detail" in done && done.detail ? `. The account needs a look: ${done.detail}` : ""}`);
    }
    await askDelivery(provider);
  } catch (error) {
    // Most likely the database is away for a moment. Only the kind of error: its text could hold a phone.
    console.error(`Trying again soon: ${(error as { code?: string }).code ?? (error as Error).name}`);
  }
  for (let waited = 0; waited < PAUSE && !stopping; waited += 250) await new Promise((r) => setTimeout(r, 250));
}
await prisma.$disconnect();
