# Budget

A mobile-first personal budgeting app that runs entirely in your browser. It is a Progressive Web App (PWA): install it on your phone's home screen and it works offline like a native app.

- **Private:** all data stays on your device in IndexedDB. There is no server and no account.
- **No build step:** plain HTML, CSS and JavaScript. GitHub Pages serves the files as they are.
- **Currency:** USD.

## Features

- **Dashboard** for any month: total income, planned spending (the sum of category budgets), actual spending, money left (income − spent), and a progress bar for each category that turns red when you go over budget. Tap a category to see its transactions.
- **Categories:** add, edit and delete, each with a name, color and monthly budget. It starts with Rent, Utilities, Groceries, Gas, Eating Out, Subscriptions and Savings (budgets start at $0; set them in Settings). Deleting a category moves its transactions to "Uncategorized".
- **Transactions:** add, edit and delete expenses with an amount, category, date and optional note. The green **+** button adds one from anywhere.
- **Income:** log paychecks and side money for each month (Transactions → Income, or the **+** button → Income).
- **Recurring items:** fixed monthly amounts (rent, bills, savings) with a name, amount, category and day of the month. They appear in every month from the month you create them. Tap **Mark paid** to log one as a transaction for that month; tap **Paid** to undo. Editing an item changes the month you are viewing and every month after it; earlier months keep the old values. Deleting one removes it from the viewed month onward.
- **Savings goals:** name, target amount, monthly contribution and amount saved so far, with a progress bar and an estimated finish date. **Add money** adds to the saved amount.
- **Settings:** export and import all data as a JSON backup, export transactions as CSV, and erase all data (you must type ERASE to confirm).

The app calls `navigator.storage.persist()` so the browser does not clear your data when space runs low. Settings shows whether persistent storage is on.

## Files

```
index.html          App shell
css/app.css         Styles ("Cozy Night Farm" pixel theme, safe-area padding)
fonts/              Pixelify Sans pixel font (SIL Open Font License, see OFL.txt)
js/app.js           Views, forms, routing, service worker registration
js/store.js         Data model and budgeting logic
js/db.js            IndexedDB wrapper
js/ui.js            Bottom sheets, dialogs, toasts
js/util.js          Money and date helpers
sw.js               Service worker (offline cache)
manifest.json       PWA manifest
icons/              App icons
.nojekyll           Tells GitHub Pages to serve files as they are
```

## Deploy on GitHub Pages

1. Push this repository to GitHub, with the app files on the branch you want to publish (usually `main`).
2. On GitHub, open the repository and go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
4. Choose the branch (for example `main`) and the **/ (root)** folder, then click **Save**.
5. Wait a minute or two. The page shows the address, such as `https://<your-username>.github.io/budget-app/`.

The app uses only relative paths, so it works at that sub-path without changes. GitHub Pages serves it over HTTPS, which service workers and installation require.

### Publishing an update

Every time you change any file, open `sw.js` and raise the version number:

```js
const VERSION = 2; // was 1
```

Then commit and push. The next time you open the app (online), it downloads the new files in the background and shows **"A new version is ready"** with an **Update** button. Tap it to reload into the new version. If you add a new file, also add it to the `ASSETS` list in `sw.js`.

GitHub Pages can take a few minutes to publish, and it caches files for up to 10 minutes, so an update may not appear right away.

## Install on iPhone (Safari)

1. Open the app's address in **Safari** (other browsers on iPhone can also do this on iOS 16.4 and later, but Safari is the most reliable).
2. Tap the **Share** button (the square with an arrow).
3. Scroll down and tap **Add to Home Screen**. Turn on **Open as Web App** if you see it.
4. Tap **Add**. Open **Budget** from your home screen.

Notes for iPhone:

- The home-screen app has its own storage, separate from Safari. Data you entered in a Safari tab does not carry over; use Export / Import backup to move it.
- Safari can erase website data that has not been used for several weeks, but this does not apply to apps added to the home screen. Even so, export a backup now and then.
- On iPhone, **Export backup** and **Export transactions (CSV)** open the share sheet. Choose **Save to Files** (or AirDrop, Mail, and so on).
- To import, tap **Import backup** and choose the file from Files.

## Install on Android (Chrome)

1. Open the app's address in **Chrome**.
2. Tap **Install app** if a banner appears, or tap the **⋮** menu and choose **Add to Home screen** (or **Install app**).
3. Tap **Install**. Open **Budget** from your home screen or app drawer.

Exports are saved to your Downloads folder.

## Run locally

Service workers need a web server (not `file://`). From the repository folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Backup format

The JSON backup holds every record (`categories`, `transactions`, `income`, `recurring`, `goals`). Amounts are stored in cents (for example `1250` is $12.50) and dates as `YYYY-MM-DD`. Importing a backup replaces all data in the app after you confirm.
