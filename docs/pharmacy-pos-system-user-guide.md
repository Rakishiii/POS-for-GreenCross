# Pharmacy POS System User Guide

This guide walks through the system in the same order most staff will use it: creating accounts, checking the dashboard, managing inventory, medicines, promotions, suppliers, sales, and audit logs.

## Who Can Access What

The system uses role-based access.

- Cashier: primarily uses Point of Sale and receipt screens.
- Pharmacist: can work with medicine and inventory tasks.
- Manager: can work with medicine, inventory, and sales management tasks.
- Admin: has full access, including account creation, promotions, suppliers, and all management tools.

Some pages are restricted in the sidebar. If you do not see a page, your role probably does not allow it.

## 1. Creating an Account

Account creation is an Admin-only task.

### Steps

1. Sign in as an Admin.
2. Open the sidebar and click Accounts.
3. Click Create Account.
4. Fill in the employee details:
   - Name
   - Email
   - Password
   - Confirm Password
5. Choose the correct role:
   - Cashier
   - Pharmacist
   - Manager
   - Admin
6. Click Create Account.
7. Wait for the success message.
8. The system will redirect you back to the Accounts page.

### Tips

- Use a real staff email so the account is easy to identify later.
- Keep passwords at least 6 characters long.
- Only assign Admin access to trusted users.

## 2. Dashboard

The Dashboard is the control center of the system.

### What You See

- Sales Today
- Transactions Today
- Average Sale Today
- Sales This Week
- Sales This Month
- Low Stock Items
- Near Expiry Batches

### How to Use It

1. Open Dashboard from the sidebar.
2. Check Sales Today to see how much was sold for the current day.
3. Review Transactions Today to see how busy the store is.
4. Use Average Sale Today to understand typical basket size.
5. Check Low Stock Items for medicines that need replenishing.
6. Review Near Expiry Batches to find stock that should be sold first or promoted.
7. Use the quick buttons at the top to jump to New Sale or Manage Stock.

### Best Practice

- Start each shift by checking low stock and near-expiry batches.
- Use the dashboard as a quick daily control screen before opening the POS.

## 3. Inventory

The Inventory page is used to search, review, and manage stock.

### Who Can Manage It

- Pharmacist
- Manager
- Admin

If your role is lower than those, the page is read-only.

### Steps

1. Open Inventory from the sidebar.
2. Use the search box to find a medicine quickly.
3. Review the medicine details shown in the list.
4. Check quantity in stock and expiry date.
5. If you have permission, edit or delete the item from the medicine tools.

### What to Look For

- Stock that is at or below the reorder level.
- Medicines with an expiry date approaching soon.
- Medicines that need supplier review.

## 4. Medicines

The Medicines section is where stock items are created and maintained.

### Main Actions

- Add Medicine
- Add Batch
- Edit Medicine
- Delete Medicine

### Steps to Add a New Medicine

1. Open Medicines from the sidebar.
2. Click Add Medicine.
3. Fill in the required fields.
4. Enter the name, category, strength, prices, stock, and expiry date.
5. Mark Requires Prescription if needed.
6. Save the medicine.

### Steps to Add a Batch

1. Open Medicines from the sidebar.
2. Click Add Batch.
3. Select the medicine that is receiving new stock.
4. Enter batch details such as batch number, quantity, expiry date, supplier, and prices.
5. Save the batch.
6. The medicine stock and expiry information will update from the batch.

### When to Use Add Medicine vs Add Batch

- Use Add Medicine when you are creating a product for the first time.
- Use Add Batch when new stock arrives for an existing product.

### Good Practice

- Keep batch numbers consistent and traceable.
- Match expiry dates carefully.
- Double-check stock quantities before saving.

## 5. Promotions

Promotions are Admin-only.

This section is used for batch-specific discounts, especially near-expiry stock.

### What It Does

- Lets you create promotions tied to specific batches.
- Helps you reduce near-expiry stock without changing untouched batches.
- Supports percent discounts, fixed discounts, and Buy 1 Take 1 style promotions.

### Steps

1. Open Promotions from the sidebar.
2. Review the near-expiry batches shown on the page.
3. Choose the batches you want to include in a promotion.
4. Fill in the promotion name.
5. Select the promotion type:
   - Percent discount
   - Fixed discount
   - Buy 1 Take 1
6. Enter the discount value or BOGO rule depending on the type.
7. Set the start and end dates if needed.
8. Save the promotion.

### Tips

- Use a clear promotion name like Near-expiry Amoxicillin.
- Only attach the batches you want affected.
- Leave healthy stock out of the promotion if you want it sold normally.

## 6. Suppliers

Suppliers is Admin-only.

This page shows supplier records and the medicines or batches linked to them.

### How to Use It

1. Open Suppliers from the sidebar.
2. Search for a supplier name, medicine name, or batch number.
3. Review the supplier card.
4. Check the medicines and batches associated with that supplier.
5. Use the batch edit tool if you need to update batch details.
6. Use delete carefully, because supplier changes affect linked stock records.

### What to Check

- Which supplier sent the latest stock.
- Which batch is nearest to expiry.
- Whether a medicine still has active batches.

## 7. Point of Sale

The Point of Sale page is where sales are created.

### Steps to Make a Sale

1. Open Point of Sale from the sidebar.
2. Search for the medicine you want to sell.
3. Pick the correct stock option if more than one appears.
4. Add the item to the cart.
5. Adjust the quantity if needed.
6. Choose a discount option if the customer qualifies.
7. Select the payment method.
8. Review the summary.
9. Click Complete Sale.

### What Happens During Sale

- The system checks stock before completing the transaction.
- Expired items are blocked.
- Batch-based promotions are applied when the selected stock is part of a promotion.
- The receipt is generated immediately after the sale.

### Important Notes

- If a medicine has a promo batch, the cart and receipt should show the promotional pricing context.
- The system reduces inventory automatically when the sale is completed.
- Use the receipt screen for printing or verifying the transaction.

## 8. Receipt

After completing a sale, the receipt page shows the final transaction.

### How to Use It

1. Complete a sale from the POS.
2. The system opens the receipt page for that sale.
3. Review item names, quantities, unit prices, subtotal, discounts, and total.
4. Print the receipt if needed.
5. Use New Sale to start another transaction.

### What the Receipt Shows

- Store name
- Date and time
- Item breakdown
- Payment method
- Sold by
- Final receipt total

## 9. Sales

The Sales page is for reviewing old transactions.

### Access

- Manager and Admin can edit or delete sales.
- Other roles can view sales history only, if allowed by the app session.

### Steps

1. Open Sales from the sidebar.
2. Browse the list of transactions.
3. Open a sale card to inspect the item details.
4. If you have permission, click Edit to change quantities.
5. If needed, click Delete to remove a sale record.
6. Always confirm carefully before deleting, because sales affect stock and reporting.

### Good Practice

- Use sales history for verification and corrections.
- Avoid editing completed sales unless you are sure the transaction was entered incorrectly.

## 10. Audit

The Audit page stores a history of important medicine and sales changes.

### Who Can Manage It

- Manager
- Admin

### Steps

1. Open Audit from the sidebar.
2. Review the list of change logs.
3. Filter by All, Edits, or Deletions.
4. Open the details of a log entry to see what changed.
5. If you have permission, delete a single log or clear all logs.

### What the Audit Log Is For

- Tracking medicine updates
- Tracking medicine deletions
- Tracking sales changes
- Reviewing who made a change and when

## Suggested Daily Workflow

1. Start by checking the Dashboard.
2. Review low stock and near-expiry items.
3. Open Inventory or Medicines to inspect stock if needed.
4. Add batches for incoming supplier stock.
5. Create or update promotions for near-expiry batches.
6. Use Point of Sale to complete customer purchases.
7. Print receipts as needed.
8. Check Sales and Audit at the end of the day for verification.

## Quick Navigation Summary

- Dashboard: overall status and alerts
- Inventory: search and stock review
- Medicines: add and manage products and batches
- Promotions: near-expiry batch discounts
- Suppliers: supplier-linked stock records
- Sales: transaction history and corrections
- Audit: change tracking and accountability

## Final Notes

- Keep roles tight and only give access a staff member truly needs.
- Use batches for stock accuracy and promotions.
- Use the dashboard daily so low stock and near-expiry items do not get missed.