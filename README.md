# Pharmacy POS (GreenCross)

Local development notes

- Run in development:

```powershell
$env:HOST='0.0.0.0'
npm install
npm run dev
```

- Build and run production:

```powershell
$env:HOST='0.0.0.0'
npm run build
npm run start
```

- Do NOT commit `.env` files or the local database. See `.gitignore`.

If you want me to create branches or add CI, tell me which provider (GitHub Actions, etc.).
# Pharmacy POS System

A complete, production-ready Point of Sale system for pharmacies built with Next.js 14, TypeScript, Prisma, and SQLite.

## Features

### 1. Medicine Management
- Add, edit, and delete medicines
- Track medicine details (name, generic name, dosage form, strength, price, stock)
- Expiry date tracking
- Reorder level alerts
- Prescription requirement flags
- Search by medicine or generic name

### 2. Point of Sale (POS)
- Real-time medicine search
- Shopping cart management
- Quantity validation against stock
- Expiry date checking (prevents selling expired items)
- Stock level checking (prevents overselling)
- Automatic alerts for:
  - Prescription-required medicines
  - Low stock items
- Discount options:
  - Senior citizen (20%)
  - Custom percentage discount
- Multiple payment methods (Cash, Card, E-wallet)
- Automatic stock deduction upon sale

### 3. Sales Dashboard
- Total sales today
- Total sales this week
- Total sales this month
- Number of transactions today
- Low stock item count

### 4. Receipt System
- Printable receipts
- Transaction details
- Item breakdown
- Discount information
- Payment method tracking

## Tech Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript
- **Styling**: Tailwind CSS
- **Database**: SQLite with Prisma ORM
- **Runtime**: Node.js

## Prerequisites

- Node.js 18+ installed
- npm or yarn package manager

## Installation

### 1. Install Dependencies

```bash
npm install
```

Required packages:
- next ^14.2.0
- react ^18.3.0
- react-dom ^18.3.0
- @prisma/client ^5.14.0
- prisma ^5.14.0
- typescript ^5.4.0
- tailwindcss ^3.4.0

### 2. Initialize Database

Generate Prisma client:
```bash
npx prisma generate
```

Apply the database migrations:
```bash
npx prisma migrate dev
```

If you change `prisma/schema.prisma` later, run `npx prisma generate` again after the migration step.

### Updating schema and applying migrations (example)

If the repository schema changes (for example we added support for multiple generic names), follow these steps on the machine running the app:

```bash
# 1. Install deps (if not already)
npm install

# 2. Create and apply the migration
npx prisma migrate dev --name add_generic_names

# 3. Regenerate Prisma client
npx prisma generate

# 4. (Optional) Run migration helper to populate existing rows
node ./scripts/migrate-generic-names.mjs

# 5. Rebuild app (for production)
npm run build

# 6. Restart server
npm run start
```

Note: The migration step updates `prisma/dev.db` in-place. If you want to preserve a copy of the DB before applying, copy `prisma/dev.db` to a safe location first.

### 3. Seed Database (Optional)

Populate with sample medicines:
```bash
npx tsx prisma/seed.ts
```

This will create 8 sample medicines with varying stock levels, expiry dates, and prescription requirements.

### 4. Run Development Server

```bash
npm run dev
```

Visit http://localhost:3000

## Project Structure

```
pharmacy-pos/
├── app/
│   ├── api/
│   │   ├── medicines/
│   │   │   ├── [id]/
│   │   │   │   └── route.ts       # Update/Delete medicine
│   │   │   ├── search/
│   │   │   │   └── route.ts       # Search medicines
│   │   │   └── route.ts           # Create medicine
│   │   └── sales/
│   │       └── route.ts           # Create sale
│   ├── dashboard/
│   │   └── page.tsx               # Dashboard page
│   ├── medicines/
│   │   ├── add/
│   │   │   └── page.tsx           # Add medicine
│   │   ├── edit/
│   │   │   └── [id]/
│   │   │       └── page.tsx       # Edit medicine
│   │   ├── DeleteButton.tsx       # Client component for delete
│   │   ├── MedicineForm.tsx       # Client component for form
│   │   └── page.tsx               # List medicines
│   ├── pos/
│   │   └── page.tsx               # POS interface
│   ├── receipt/
│   │   └── [id]/
│   │       └── page.tsx           # Receipt page
│   ├── globals.css                # Global styles
│   ├── layout.tsx                 # Root layout
│   └── page.tsx                   # Home page
├── lib/
│   └── prisma.ts                  # Prisma client singleton
├── prisma/
│   ├── schema.prisma              # Database schema
│   └── seed.ts                    # Database seed file
├── package.json
├── tsconfig.json
├── tailwind.config.js
├── postcss.config.js
└── next.config.js
```

## Database Schema

### Medicine
- id (auto-increment)
- medicine_name
- generic_name
- dosage_form (tablet, syrup, capsule, injection, etc.)
- strength (e.g., 500mg)
- selling_price
- quantity_in_stock
- expiry_date
- reorder_level
- requires_prescription (boolean)
- created_at
- updated_at

### Sale
- id
- sale_date
- total_amount
- discount_amount
- final_amount
- payment_method

### SaleItem
- id
- sale_id (foreign key)
- medicine_id (foreign key)
- quantity
- price

## Usage Guide

### Adding a Medicine

1. Navigate to "Medicines" in the navigation
2. Click "Add Medicine"
3. Fill in all required fields
4. Check "Requires Prescription" if applicable
5. Click "Add Medicine"

### Making a Sale

1. Navigate to "POS" in the navigation
2. Search for a medicine by name or generic name
3. Click on a medicine to add it to the cart
4. Adjust quantities as needed
5. Select discount type (if applicable)
6. Choose payment method
7. Click "Complete Sale"
8. View/Print the receipt

### Viewing Dashboard

1. Navigate to "Dashboard"
2. View sales statistics and alerts

## Validation & Safety Features

- **Expiry Check**: System prevents selling expired medicines
- **Stock Validation**: Cannot sell more than available stock
- **Prescription Alerts**: Warns when prescription medicines are sold
- **Low Stock Alerts**: Notifies when stock reaches reorder level
- **Transaction Integrity**: Uses database transactions to ensure data consistency

## Build for Production

```bash
npm run build
npm start
```

## Updating the POS (keeps all data)

Run **`update-pharmacy.bat`** on the store laptop while the POS is stopped (`stop-pharmacy.bat` first). It:

1. Downloads the newest code from GitHub (if the folder is a Git clone)
2. Installs packages and fills in missing `.env` settings
3. Saves a full database backup to `backups/before-update-<date-time>.sqlite`
4. Updates the database structure without deleting data (stops instead if a change would delete data)
5. Rebuilds the app

Then start the POS with `start-pharmacy.bat`. Medicines, batches, sales and accounts stay in `prisma/dev.db`.

## Online demo page

The `docs` folder holds a working copy of the POS for showing the system to others:
https://rakishiii.github.io/POS-for-GreenCross/

It looks and works like the real app (sidebar, Point of Sale, receipts, sales history, inventory,
add product, stock adjustment, reports and the admin pages) but uses made-up products, sales and staff.
It runs entirely in the visitor's browser: no server, and it never touches the store database. Each
visitor's changes stay in their own browser, and **Reset demo** puts the sample data back. The login
page lists a demo account for each role.

- Pages and sample data: `docs/js/*.js` and `docs/data.js`
- Styles: built from the app's own `app/globals.css` and Tailwind config. After changing the demo or the
  app's styles, run `node scripts/build-demo-css.mjs` to rebuild `docs/assets/app.css`.

To publish it free with GitHub Pages: repository **Settings > Pages**, Source **Deploy from a branch**,
Branch **main**, folder **/docs**, then **Save**.

## Environment Variables

Created automatically in `.env` by `scripts/ensure-env.mjs` (runs on every start):

- `DATABASE_URL`: the SQLite file, `file:./dev.db` → `prisma/dev.db`
- `SESSION_SECRET`: random key that signs login cookies
- `BACKUP_RETENTION_DAYS`: days to keep daily backups (default 90)

## Troubleshooting

### Database Issues

Reset database:
```bash
rm prisma/dev.db
npx prisma db push
npx tsx prisma/seed.ts
```

### Prisma Client Issues

Regenerate client:
```bash
npx prisma generate
```

If Prisma types or migrations change, restart the dev server after regenerating the client.

### Automatic Backups

Use the manual backup command any time:

```bash
npm run backup:today
```

For automatic daily backups on Windows at 7:30 PM, run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-daily-backup-task.ps1
```

That scheduled backup keeps files for 21 days by default. If you stop the app with `stop-pharmacy.bat`, it also runs a backup first. A sudden power loss or crash cannot trigger a backup reliably, so the scheduled task is still the important safety net.

### Type Errors

Ensure TypeScript is properly configured:
```bash
npm run build
```

## License

MIT

## Support

For issues or questions, please create an issue in the repository.
