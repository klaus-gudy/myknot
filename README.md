This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, start the database. Postgres runs in Docker (see `docker-compose.yml`), not on your machine:

```bash
cp .env.example .env
npm run db:up        # starts Postgres on localhost:5450
npm run db:migrate   # applies Prisma migrations
```

Stop it with `npm run db:down`; data persists in the `myknot-db-data` volume.

If `npm run db:up` fails after Docker restarts (for example "Could not attach to network ... not found"), recreate the container. Your data is kept, because it lives in the volume:

```bash
npm run db:recreate
```

To try the app with a lot of data, add a large made-up event. The accounts to log in with, and their password, are at the top of `scripts/seed-demo.ts`:

```bash
npm run db:demo
```

Then run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:4100](http://localhost:4100) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
