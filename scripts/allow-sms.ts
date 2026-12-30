// Sets how many SMS myknot may send for an event in all. Each costs credits, so
// events start with 0 and only whoever runs myknot can change it.
//
//   npm run sms:allow -- <the event's name in its address> <number>
import "dotenv/config";
import { prisma } from "@/lib/prisma";

const [slug, typed] = process.argv.slice(2);
if (!slug || !/^\d{1,6}$/.test(typed ?? "")) {
  console.error("Use: npm run sms:allow -- demo-wedding 100");
  process.exitCode = 1;
} else {
  const { count } = await prisma.event.updateMany({ where: { slug }, data: { smsLimit: Number(typed) } });
  if (count === 0) process.exitCode = 1;
  console.log(count === 1 ? `${slug} may send ${Number(typed)} SMS in all.` : `There is no event "${slug}".`);
}
await prisma.$disconnect();
