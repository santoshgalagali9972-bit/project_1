# Shree Guru Basav Kirani Store — Ghatanatti, Athani Taluk

Full-stack web application for **Shree Guru Basav Kirani Store** (*ಶ್ರೀ ಗುರು ಬಸವ ಕಿರಾಣಿ ಸ್ಟೋರ್*), Ghatanatti Village, Athani Taluk, Belagavi, Karnataka.

## Features
- **Family Groceries & Daily Needs:** Sugar, washing powders, soaps, rice, dal, cooking oil, atta, tea, toothpaste, snacks, and puja essentials with Kannada/English labels.
- **Student Items:** Notebooks, registers, pens, pencil boxes, geometry boxes, exam pads, files, chart papers, sketch pens, and calculators.
- **Xerox, Color/B&W Print & Passport Photo Studio:** Interactive price calculator + 4×6 passport photo sheet canvas preview.
- **All Recharges & Bills:** Mobile Prepaid/Postpaid, DTH TV, HESCOM Electricity (Athani), and FASTag.
- **Customer Accounts & Private Receipts:** Visitors create an account or sign in on `/`, select their payment method (`UPI / PhonePe`, `Google Pay`, or `Cash`), and view only their own orders, bills, and printable receipts.
- **Private Owner Dashboard (`/owner`):** Dedicated portal for store owner **Alagond Galagali** to view all customer accounts, full order details, update statuses, generate walk-in POS bills, and manage inventory.

## Run Locally
```bash
npm start
```
Server listens on `http://0.0.0.0:3456` (or `process.env.PORT`).

## Deploy to Always-On Free Hosting (24×7 Permanent URL)
This app uses built-in Node.js modules with zero external `npm` dependencies, so it deploys cleanly anywhere:

### Option 1: Render (Recommended — includes `render.yaml`)
1. Push this repo to GitHub.
2. Go to https://dashboard.render.com/ → **New +** → **Web Service** → connect your GitHub repo.
3. Build Command: *(leave blank)* • Start Command: `node server.js` • Plan: **Free**.
4. Your permanent HTTPS URL (e.g. `https://shree-guru-basav-kirani-store.onrender.com`) will work 24×7 on every phone and PC!

### Option 2: Railway / Koyeb
- Connect your GitHub repository; it will auto-detect `package.json` (`npm start`) and `Procfile`.
