// Sets how many SMS or emails myknot may send for an event in all. SMS cost
// credits and all events share one mail account, so events start with 0 and only
// whoever runs myknot can change it.
//
//   npm run sms:allow -- <the event's name in its address> <number>
//   npm run email:allow -- <the event's name in its address> <number>
import "dotenv/config";
import { prisma } from "@/lib/prisma";

const [channel, slug, typed] = process.argv.slice(2);
const isEmail = channel === "email";
if ((!isEmail && channel !== "sms") || !slug || !/^\d{1,6}$/.test(typed ?? "")) {
  console.error(`Use: npm run ${isEmail ? "email" : "sms"}:allow -- demo-wedding 100`);
  process.exitCode = 1;
} else {
  const limit = Number(typed);
  const { count } = await prisma.event.updateMany({ where: { slug }, data: isEmail ? { emailLimit: limit } : { smsLimit: limit } });
  if (count === 0) process.exitCode = 1;
  console.log(count === 1 ? `${slug} may send ${limit} ${isEmail ? "emails" : "SMS"} in all.` : `There is no event "${slug}".`);
}
await prisma.$disconnect();
