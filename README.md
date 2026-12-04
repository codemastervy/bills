# Bills

Everything you pay regularly, in one place: rent, power, phone, subscriptions, insurance.

**[Open the app](https://codemastervy.github.io/bills/)**. It\'s the full app, not a demo: nothing to sign up for, and everything you enter is saved in your browser on your device.

<p>
  <img src="docs/screenshots/laptop.png" alt="bills on a laptop" width="49%">
  <img src="docs/screenshots/laptop-2.png" alt="Another bills screen on a laptop" width="49%">
</p>
<p align="center"><img src="docs/screenshots/phone.png" alt="bills on a phone" width="280"></p>

- **Upcoming:** what's late, due in the next 7 days, this month and later, with every repeat of weekly bills.
- **Paid:** one tap moves a bill to its next due date and keeps a payment history (with undo).
- **Auto-pay** bills mark themselves paid on the day and never nag.
- **Totals:** next 30 days, per month and per year; spending by category and your biggest costs.
- **Reminders:** notifications while the app is open, and a calendar file (.ics) with repeating events and alerts for Apple, Google or Outlook Calendar.
- **Dates done properly:** a bill due on the 31st is due on the 28th in February and back on the 31st in March.
- **Private:** everything is stored in your browser. Back up and restore as a JSON file.
- Works on phones, tablets and laptops, in light and dark mode, and installs as an app.

## Sync across devices (optional, not switched on)

A Cloudflare Worker with passkey sign-in and a D1 database is ready in `worker/`, and the app side is in `src/cloud/`. It stays off until you deploy the Worker and set one repo variable. See [docs/CLOUD.md](docs/CLOUD.md).

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm test
npm run build    # static files in dist/, host anywhere
```
