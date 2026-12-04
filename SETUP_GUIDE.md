# 🏥 Pharmacy POS System - Complete Setup & Usage Guide

## 📋 Table of Contents
1. [Installation](#installation)
2. [First Time Setup](#first-time-setup)
3. [Running the Application](#running-the-application)
4. [Feature Guide](#feature-guide)
5. [Database Management](#database-management)
6. [Troubleshooting](#troubleshooting)

---

## Installation

### Prerequisites
- Node.js 18 or higher
- npm (comes with Node.js)

### Step 1: Install Dependencies

```bash
npm install
```

This will install:
- Next.js 14
- React 18
- TypeScript
- Prisma ORM
- Tailwind CSS
- All necessary dependencies

---

## First Time Setup

### Option A: Automated Setup (Recommended)

```bash
chmod +x setup.sh
./setup.sh
```

### Option B: Manual Setup

```bash
# 1. Generate Prisma Client
npx prisma generate

# 2. Create Database
npx prisma db push

# 3. Seed Sample Data (Optional but recommended)
npx tsx prisma/seed.ts

# 4. Start Development Server
npm run dev
```

---

## Running the Application

### Development Mode
```bash
npm run dev
```

Access at: **http://localhost:3000**

### Production Build
```bash
npm run build
npm start
```

---

## Feature Guide

### 🏠 Home Page (/)
- Welcome screen
- Quick access to Dashboard and POS

### 📊 Dashboard (/dashboard)

**What you'll see:**
- Total Sales Today
- Number of Transactions Today
- Total Sales This Week
- Total Sales This Month
- Low Stock Item Count

**Features:**
- Real-time statistics
- Automatic aggregation of sales data
- Stock monitoring

### 💊 Medicine Management (/medicines)

**View All Medicines:**
- Complete medicine inventory
- Color-coded status badges:
  - 🔴 Red: Expired
  - 🟡 Yellow: Low Stock
  - 🔵 Blue: Requires Prescription
- Search functionality

**Add New Medicine:**
1. Click "Add Medicine"
2. Fill in required fields:
   - Medicine Name
   - Generic Name
   - Dosage Form (Tablet, Capsule, Syrup, etc.)
   - Strength (e.g., 500mg)
   - Selling Price
   - Quantity in Stock
   - Expiry Date
   - Reorder Level (alert threshold)
   - Requires Prescription (checkbox)
3. Click "Add Medicine"

**Edit Medicine:**
1. Find medicine in list
2. Click "Edit"
3. Modify fields as needed
4. Click "Update Medicine"

**Delete Medicine:**
1. Find medicine in list
2. Click "Delete"
3. Confirm deletion

**Search:**
- Type in search box
- Searches both medicine name and generic name
- Results update automatically

### 🛒 Point of Sale (/pos)

**Making a Sale:**

1. **Search for Medicine**
   - Type medicine name or generic name
   - Click on medicine from dropdown
   - Medicine is added to cart

2. **Manage Cart**
   - Adjust quantities using number input
   - Remove items with "Remove" button
   - Quantities are validated against stock

3. **Apply Discounts**
   - No Discount (default)
   - Senior (20% automatic)
   - Custom (enter percentage)

4. **Select Payment Method**
   - Cash
   - Card
   - E-wallet

5. **Complete Sale**
   - Review summary
   - Click "Complete Sale"
   - Automatically redirected to receipt

**Safety Features:**
- ❌ Cannot sell expired medicines
- ❌ Cannot sell more than available stock
- ⚠️ Alerts for prescription medicines
- ⚠️ Alerts for low stock items

### 🧾 Receipt (/receipt/:id)

**Features:**
- Professional receipt layout
- Complete transaction details
- Item breakdown with quantities and prices
- Discount information
- Payment method
- Transaction ID
- Date and time

**Actions:**
- Print Receipt (opens print dialog)
- New Sale (returns to POS)

---

## Database Management

### View Database Content
```bash
npx prisma studio
```
Opens a GUI at http://localhost:5555

### Reset Database
```bash
rm prisma/dev.db
npx prisma db push
npx tsx prisma/seed.ts
```

### Backup Database
```bash
npm run backup:today
```
Saves a complete snapshot to `backups/dev-YYYY-MM-DD.sqlite.gz` (safe while the POS is running).
Do not copy `prisma/dev.db` by hand while the server runs: in WAL mode the newest sales may
still be in `prisma/dev.db-wal`.

### Restore Database
1. Stop the POS (`stop-pharmacy.bat`).
2. Unzip the backup (e.g. with 7-Zip) to get `dev-YYYY-MM-DD.sqlite`.
3. Delete `prisma/dev.db-wal` and `prisma/dev.db-shm` if they exist.
4. Replace `prisma/dev.db` with the unzipped file (rename it to `dev.db`).
5. Start the POS again.

### Database Location
- File: `prisma/dev.db`
- Type: SQLite
- Can be opened with any SQLite browser

---

## Sample Data Included

When you run the seed script, you get:

1. **Paracetamol** (500mg Tablet) - ₱5.50
   - Stock: 500
   - No prescription needed

2. **Amoxicillin** (500mg Capsule) - ₱15.00
   - Stock: 200
   - Requires prescription

3. **Biogesic** (500mg Tablet) - ₱6.00
   - Stock: 300
   - No prescription needed

4. **Ibuprofen** (200mg Tablet) - ₱8.50
   - Stock: 25 (Low stock!)
   - No prescription needed

5. **Cetirizine** (10mg Tablet) - ₱7.00
   - Stock: 150
   - No prescription needed

6. **Omeprazole** (20mg Capsule) - ₱12.00
   - Stock: 100
   - Requires prescription

7. **Cough Syrup** (120ml) - ₱85.00
   - Stock: 60
   - No prescription needed

8. **Metformin** (500mg Tablet) - ₱10.00
   - Stock: 18 (Low stock!)
   - Requires prescription

---

## Troubleshooting

### Common Issues

**1. Port 3000 Already in Use**
```bash
npm run dev -- -p 3001
```

**2. Database Locked**
- Close Prisma Studio
- Close any other apps accessing the database
- Restart the dev server

**3. Prisma Client Not Generated**
```bash
npx prisma generate
```

**4. Build Errors**
```bash
rm -rf .next
rm -rf node_modules
npm install
npm run dev
```

**5. TypeScript Errors**
```bash
npm run build
```
This will show all TypeScript errors

**6. Database Migration Issues**
```bash
rm prisma/dev.db
npx prisma db push
npx tsx prisma/seed.ts
```

### Error Messages

**"Module not found"**
- Run `npm install`

**"Cannot find module '@prisma/client'"**
- Run `npx prisma generate`

**"Database file is locked"**
- Close Prisma Studio
- Restart application

**"Port already in use"**
- Change port: `npm run dev -- -p 3001`
- Or kill process using port 3000

---

## File Structure Overview

```
pharmacy-pos/
├── app/                    # Next.js App Router
│   ├── api/               # API routes
│   ├── dashboard/         # Dashboard page
│   ├── medicines/         # Medicine CRUD pages
│   ├── pos/              # Point of Sale
│   └── receipt/          # Receipt pages
├── lib/                   # Utilities
│   └── prisma.ts         # Prisma client
├── prisma/               # Database
│   ├── schema.prisma     # Database schema
│   └── seed.ts          # Sample data
└── README.md            # Documentation
```

---

## Production Deployment

### Build for Production
```bash
npm run build
```

### Run Production Server
```bash
npm start
```

### Environment Variables (Optional)

For production with PostgreSQL:

1. Update `prisma/schema.prisma`:
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

2. Set environment variable:
```bash
DATABASE_URL="postgresql://user:password@localhost:5432/pharmacy"
```

3. Migrate:
```bash
npx prisma migrate dev
```

---

## Support & Updates

### Check for Updates
```bash
npm outdated
```

### Update Dependencies
```bash
npm update
```

### Clear Cache
```bash
rm -rf .next
rm -rf node_modules
npm install
```

---

## Tips & Best Practices

1. **Regular Backups**: Backup `prisma/dev.db` regularly
2. **Stock Management**: Monitor low stock alerts daily
3. **Expiry Dates**: Check expired medicines weekly
4. **Testing**: Use sample data to test before real use
5. **Data Entry**: Always double-check medicine details
6. **Security**: In production, add authentication
7. **Receipts**: Always print/save receipts

---

## Next Steps

After setup:
1. ✅ Add your actual medicine inventory
2. ✅ Adjust reorder levels based on usage
3. ✅ Test the complete sales workflow
4. ✅ Train staff on the system
5. ✅ Set up regular database backups

---

## Contact & Support

For issues:
1. Check this guide
2. Check README.md
3. Check error messages in console
4. Reset database if needed

Enjoy your new Pharmacy POS System! 🎉
