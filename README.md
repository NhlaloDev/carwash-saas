# SparkBay — car wash operations system

Records every car that comes through the wash: the plate, the driver, the
service, who washed it, what it cost and whether the money was taken. Built
MVC on Node/Express with a JSON-file database, and designed for a phone first,
because the people using it are standing in a wet yard, not sitting at a desk.

---

## Running it

```bash
npm install
npm start          # http://localhost:4000
```

First boot seeds the catalogue, six staff accounts and two weeks of demo jobs so
the dashboard has something to show. It never reseeds once data exists.

| Role | Username | Password |
|---|---|---|
| Owner / Admin | `admin` | `admin123` |
| Supervisor | `supervisor` | `super123` |
| Washer | `blessing` | `wash123` |
| Washer | `kagiso` | `wash123` |
| Washer | `farai` | `wash123` |
| Washer | `lerato` | `wash123` |

**Change these before anyone real uses it.** Sign in as admin → Team → Edit.

```bash
npm run reset      # wipe data/ and rebuild, demo jobs included
npm run dev        # restart on file change
```

### Going live

```bash
JWT_SECRET="a-long-random-string" PORT=80 npm start
```

`JWT_SECRET` must be set in production — the default is a known development
value, and anyone who knows it can forge a session. Other environment
variables: `PORT`, `DATA_DIR`, `CURRENCY` (default `R`), `LOCALE`
(`en-ZA`), `TZ_NAME` (`Africa/Johannesburg`).

Back up by copying the `data/` folder. That is the whole database.

---

## How the MVC fits together

| Layer | Where | Job |
|---|---|---|
| **Model** | `src/models/` | The shape of a record and the rules for changing it. Models are the only things that touch the store. |
| **View** | `public/` | The browser client staff actually use. Talks to the server over JSON only. |
| **Controller** | `src/controllers/` | Request in → model calls → response out. No business rules of its own. |
| **Routes** | `src/routes/index.js` | The entire API surface in one readable table, with the role gate on each line. |
| **Services** | `src/services/` | Pricing, metrics and reports — domain logic shared by more than one controller. |
| **Store** | `src/lib/store.js` | The only file that knows data lives in JSON. Swap this for PostgreSQL and nothing above it changes. |

```
src/
├── config.js               environment settings
├── seed.js                 first-run catalogue, staff and demo data
├── lib/
│   ├── store.js            JSON persistence: atomic writes, serialised mutations
│   ├── security.js         scrypt password hashing + HS256 JWT (node:crypto only)
│   ├── ids.js              record ids and the CW-YYYY-NNNNNN job numbers
│   └── dates.js            everything "today" means today at the wash
├── models/
│   ├── Model.js            base CRUD every model extends
│   ├── User.js             staff, roles, credentials, commission rate
│   ├── Catalog.js          branches, vehicle sizes, services, price matrix
│   ├── Vehicle.js          vehicles keyed on plate + customers
│   ├── Job.js              the wash record and its status machine
│   └── AuditLog.js         who did what, when
├── services/
│   ├── pricing.js          quoting and the washer commission split
│   ├── metrics.js          dashboard numbers
│   └── reports.js          the seven reports, in one uniform shape
├── controllers/            auth · job · catalog · people · insight
├── middleware/             auth gate, error handling
└── routes/index.js         the API table

public/
├── index.html              app shell
├── css/app.css             design tokens, layout, components, print styles
└── js/
    ├── main.js             bootstrap, navigation, route table
    ├── router.js           hash router
    ├── api.js              fetch wrapper, token handling
    ├── ui.js               DOM helpers, formatters, modals, toasts
    ├── charts.js           hand-rolled SVG charts
    └── views/              one module per screen
```

---

## How a job moves

```
queued ──assign──▶ assigned ──start──▶ washing ──finish──▶ done ──pay──▶ closed
   └───────────────────────── cancel ─────────────────────────┘
```

The desk creates and assigns. The washer starts and finishes. The desk takes the
money and closes. Nobody can skip a step, so the board always matches what is
physically happening in the bays. Illegal moves are refused with a plain
sentence, not a stack trace.

**Roles**

- **Owner / Admin** — everything, including staff, prices and the audit trail.
- **Supervisor** — capture jobs, assign, take payment, dashboard, reports. Cannot
  add staff or delete catalogue entries.
- **Washer** — sees only their own work. Can start and finish jobs assigned to
  them, and nothing else. Enforced server-side, not just hidden in the UI.

---

## Decisions worth knowing about

**The plate is the key.** Registrations are normalised on entry (`kz 44 tp gp`
and `KZ44TPGP` are the same car), so a returning vehicle fills in its own size,
make, model, colour and driver as soon as the cashier types the plate.

**Prices are copied onto the job, not referenced.** Raising prices tomorrow
never rewrites yesterday's takings. Removing a service archives it: past jobs
keep their history and stay in reports, the service just stops appearing on new
ones.

**Commission is per washer.** Each has their own rate. When two people share a
car the value splits evenly and each rate applies to their half. This feeds both
the washer's "My work" screen and the commission-payable report.

**Revenue and collected are separate numbers.** The gap between them is money
that drove away without paying, which is the number small washes usually lose.
It has its own report.

**Branch-ready.** Every job carries a `branchId`, and the dashboard and reports
already accept a branch filter. Adding a second site later is a settings screen,
not a migration.

---

## Reports

Daily summary · Job register · Washer performance · Service mix · Vehicle mix ·
Unpaid jobs · Vehicle history

All seven share one internal shape, so the same code drives the on-screen table,
the CSV export and the print layout. Filter by date range, washer, service or
vehicle size.

---

## The interface

Mobile-first, because most of the people using this are holding a phone with wet
hands. Bottom tab bar within thumb reach, 48px targets, 16px inputs so iOS does
not zoom on focus, and tables that restack into cards below 720px. On a desktop
it becomes a sidebar layout.

Charts are hand-written SVG rather than a charting library — the wash keeps
working when the line is down, and the drawing area narrows on a phone so labels
stay legible instead of being squashed.

Every car appears as a small registration plate, because that is how a yard
actually refers to a car.

---

## What it does not do yet

- **One branch in the UI.** The data model handles many; there is no branch
  switcher on screen.
- **No printed receipt for the customer.** Reports print; job tickets do not.
- **No SMS.** Driver phone numbers are captured but nothing sends to them.
- **JSON files, single process.** Fine for one wash doing a few hundred cars a
  day. If you run several servers behind a load balancer, move `store.js` to
  PostgreSQL first — concurrent writes are serialised in memory, which only
  works inside one process.
- **No photo capture** of damage on arrival.

---

## Testing notes

Verified: the full job lifecycle, refusal of illegal status transitions,
role boundaries server-side (a washer cannot take payment or edit prices),
commission splits, all seven reports plus CSV, a fresh install with zero data,
seed idempotency, and 25 simultaneous intakes producing 25 unique job numbers
with no lost writes.

Not verified: the client rendered in a real browser. No browser binary was
available in the build environment. Markup and SVG generation were validated
programmatically against live data, but do a pass on a real phone before trusting
it with a day's takings.
#   c a r w a s h - s a a s  
 