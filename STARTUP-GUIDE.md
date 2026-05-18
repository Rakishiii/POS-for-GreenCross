# 🏥 PHARMACY POS - STARTUP GUIDE

## ⚡ QUICK START (FOR CASHIERS)

### **Starting the System**

1. **Look on your Desktop** for icon: **"START Pharmacy POS"**
2. **Double-click it**
3. **Black window appears** and says "Starting server..."
4. **Wait 10 seconds**
5. **Browser automatically opens** showing the pharmacy app
6. **You're ready to sell!**

### **Stopping the System**

1. **Click on your Desktop** icon: **"STOP Pharmacy POS"**
2. **Click yes if prompted**
3. **System safely shuts down**
4. **Done!**

---

## 🛠️ SETUP (One-Time, DO THIS FIRST)

### **Step 1: Open Command Prompt**

1. Press `Windows Key + R`
2. Type: `cmd`
3. Press Enter

### **Step 2: Create Desktop Shortcuts**

1. Copy this path and paste in command prompt:
```
C:\Users\User\pharmacy-pos\create-shortcuts.bat
```

2. Press Enter

3. A window appears, click yes/agree if prompted

4. Window says "Desktop shortcuts created successfully!"

5. **Check your Desktop** - you should now see:
   - 📌 START Pharmacy POS (green, start button)
   - 📌 STOP Pharmacy POS (red, stop button)

### **Step 3: Done!**

You're all set! You never need to use command prompt again.

---

## 📝 HOW IT WORKS

### **What Happens When You Click START**

```
You click "START Pharmacy POS"
    ↓
Batch script runs automatically
    ↓
Closes any old pharmacy processes (cleanup)
    ↓
Starts the pharmacy app server
    ↓
Browser opens showing: http://localhost:3000
    ↓
You see the pharmacy dashboard
    ↓
Ready to take sales!
```

### **What Happens When You Click STOP**

```
You click "STOP Pharmacy POS"
    ↓
Script safely closes the pharmacy app
    ↓
Database is saved
    ↓
System shuts down cleanly
    ↓
Done - no data loss!
```

---

## ⚠️ IMPORTANT NOTES FOR STAFF

### **DO:**
- ✅ Click START at beginning of day
- ✅ Click STOP at end of day
- ✅ Wait 10 seconds after clicking START before opening browser
- ✅ Close browser before clicking STOP

### **DON'T:**
- ❌ Don't close the black window manually
- ❌ Don't force-close the app
- ❌ Don't unplug laptop while running

### **If Something Goes Wrong:**

**Problem:** App won't start
**Solution:** 
1. Click STOP
2. Wait 5 seconds
3. Click START again

**Problem:** Black window shows error
**Solution:**
1. Don't panic - this is normal
2. Take screenshot of error
3. Show to IT person (or ask me)

**Problem:** Browser doesn't open automatically
**Solution:**
1. Open browser (Chrome, Firefox, Edge)
2. Go to: `http://localhost:3000`
3. App loads

---

## 📂 FILES EXPLAINED

Inside `C:\Users\User\pharmacy-pos\` folder:

- **start-pharmacy.bat** → Starts the app (don't touch)
- **stop-pharmacy.bat** → Stops the app (don't touch)
- **create-shortcuts.bat** → Creates desktop icons (run once)

---

## 🚀 NEXT TIME

**Next time you want to use the pharmacy:**

1. Simply double-click **"START Pharmacy POS"** on desktop
2. Wait for browser to load
3. Start selling!

**No more typing commands. No more using command prompt.**

---

## 💡 FOR THE BOSS

### To Check if App is Running:
- Look for black window with pharmacy name
- If you see it, app is running ✅

### To Properly Close:
- Click "STOP Pharmacy POS" (don't force-close)
- Wait for completion message

### Files to Backup:
- `C:\Users\User\pharmacy-pos\prisma\dev.db` (your database)
- Backup daily!

---

**Questions? Contact IT Support**
