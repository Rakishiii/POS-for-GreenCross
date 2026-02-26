# Quick Start Guide

## Setup (First Time)

Run the setup script:
```bash
chmod +x setup.sh
./setup.sh
```

Or manually:
```bash
npm install
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
npm run dev
```

## Daily Usage

Start the server:
```bash
npm run dev
```

Visit: http://localhost:3000

## Key Features

### 1. Dashboard (/)
- View sales statistics
- Monitor low stock items

### 2. POS (/pos)
- Search medicines
- Add to cart
- Apply discounts
- Complete sales
- Get receipts

### 3. Medicine Management (/medicines)
- Add new medicines
- Edit existing medicines
- Delete medicines
- Search medicines
- View stock status

### 4. Receipts (/receipt/:id)
- View transaction details
- Print receipts

## Common Tasks

### Add Medicine
1. Go to Medicines → Add Medicine
2. Fill in details
3. Save

### Make a Sale
1. Go to POS
2. Search medicine
3. Click to add to cart
4. Adjust quantity
5. Apply discount (optional)
6. Select payment method
7. Complete Sale

### View Reports
1. Go to Dashboard
2. View statistics

## Database Management

### Reset Database
```bash
rm prisma/dev.db
npx prisma db push
npx tsx prisma/seed.ts
```

### View Database
```bash
npx prisma studio
```

## Sample Data

The seed file creates:
- 8 different medicines
- Various stock levels
- Some with low stock
- Some requiring prescription
- Different expiry dates

## Troubleshooting

### Port 3000 in use
```bash
npm run dev -- -p 3001
```

### Database locked
Close any prisma studio instances and restart

### Build errors
```bash
rm -rf .next
npm run dev
```
