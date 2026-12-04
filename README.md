# Serenity Beauty Clinic

A management system for beauty clinics, salons, and wellness centers. It covers the day-to-day work of a clinic: point of sale, client records, bookings, a live queue display, staff and services management, expenses, daily logs, and analytics.

Built with React 18, TypeScript, and Vite on the front end, and Supabase (PostgreSQL) on the back end. The interface is fully bilingual (Arabic and English) with right-to-left support, and ships with light and dark themes.

## Features

### Point of Sale
- Service cart with percentage or fixed discounts
- Multiple payment methods
- Printable receipts with client and VIP details
- Transactions recorded in real time

### Clients
- Client database with visit history, total spending, and VIP status
- Contact details, notes, and favorite services

### Bookings
- Booking calendar grouped by day with status tracking (pending, ongoing, completed, cancelled)
- Specialist assignment with conflict prevention and availability windows
- Estimated wait times based on queue and service duration

### Live Queue Display
- Screen-ready queue view for waiting areas
- Live position, predicted wait time, and progress, updated in real time

### Staff & Services
- Specialist profiles with performance stats (client counts, revenue)
- Doctor shift scheduling
- Service catalog with variants and pricing

### Business Management
- Expense tracking
- Daily logs of transactions, visits, and adjustments
- Analytics dashboard with date-range reports (revenue, expenses, activity)

### Accounts & Permissions
Three account roles, managed from the app:

| Role | Access |
|------|--------|
| **Admin** | Full access to every page and settings |
| **Cashier** | Access only to the pages an admin grants (dashboard, POS, clients, bookings, services, staff, logs, expenses, queue, analytics) |
| **Viewer** | Read-only access to granted pages; POS and Settings are always blocked |

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, TypeScript, Vite |
| Styling | Tailwind CSS, Framer Motion |
| State & Data | TanStack Query, React Hook Form, Zod |
| Backend | Supabase (PostgreSQL, Row Level Security) |
| i18n | i18next (Arabic default, English, full RTL support) |
| Charts | Recharts |
| Printing | react-to-print |
| Hosting | Vercel |

## Getting Started

### Requirements
- Node.js 18+
- A Supabase project

### Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/serenity0serenity0-stack/SerenityBeautyClinic.git
   cd SerenityBeautyClinic
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file in the project root with your Supabase credentials (from Supabase: Settings → API):
   ```env
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```

4. Apply the database schema. The SQL migrations live in the repository root; `COMPLETE_SERENITY_SCHEMA.sql` builds the full schema, and the remaining files are incremental migrations and fixes applied on top of it.

5. Start the dev server:
   ```bash
   npm run dev
   ```

### Scripts

| Command | Action |
|---------|--------|
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build locally |

## Deployment

The app deploys to Vercel (`vercel.json` is included):

1. Import the repository into Vercel.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Settings → Environment Variables.
3. Deploy. Every push to `master` triggers a rebuild.

## Project Structure

```
src/
├── components/    # Shared UI, layout, bookings, receipts, skeletons
├── contexts/      # Auth context (roles, permissions, sessions)
├── db/            # Supabase client and data hooks
├── hooks/         # Auth, language, theme, queue, portal hooks
├── lib/           # Permissions and helpers
├── locales/       # ar.json, en.json translations
├── pages/         # Dashboard, POS, Clients, Bookings, Queue, Services,
│                  # Staff, Daily Logs, Expenses, Analytics, Accounts, Settings
└── utils/         # Booking availability and other utilities
```

## Security

- All data access goes through Supabase with Row Level Security; each clinic's data is isolated by clinic ID.
- Only the Supabase anon key is used client-side; it is safe to expose and is enforced by RLS policies.
- Never commit service-role keys, database passwords, or `.env` files.

## License

Proprietary. All rights reserved.
