# Vinyl & Records: Online Store

An online storefront for vinyl records and audio accessories, built as the CS 308 Software Engineering course project at Sabancı University.

> **Status:** Sprint 5 in progress (ends Dec 31) — progress demo delivered; all core features, admin panels, live support chat, sales manager tools, returns, and demo fixes are merged. Final demo prep underway.  

---

## About

A full-stack web application where customers can browse and purchase vinyl records across categories, manage a wish list, track orders, and interact with support, alongside a role-based admin interface for sales managers, product managers, and support agents.

The store domain is **vinyl records and accessories**: genres as categories, limited stock per pressing, and product metadata tailored to records (artist, label, genre, pressing year) on top of the standard product fields.

---

## Features Implemented

### Customer

- **Catalog**: Browse by genre, search by name/description, sort by price/popularity.
- **Product Details**: Full metadata, stock status, average rating, approved comments.
- **Cart & Checkout**: Guest cart merging on login, mock bank payment, PDF invoice emailed via SMTP.
- **Orders**: Order history with status tracking (Processing, In Transit, Delivered).
- **Reviews**: Rate (1–5 stars, instant) and comment (requires manager approval) on delivered records.
- **Account**: Profile overview (`GET /api/users/me`) and wishlist management.
- **Live Chat**: Real-time support chat with attachments and agent communication.

### Staff / Admin

#### Product Manager

- Manage catalog (add/remove records, manage genres, update stock).
- View delivery list and update order statuses.
- Approve/reject pending comments.

#### Sales Manager

- View invoices (date filtered).

#### Support Agent

- **Live Chat Queue**: Claim conversations from waiting customers.
- **Customer Context**: View customer profile, cart, orders, and wishlist while chatting.
- **Real-time Messaging**: Send text and attachments (images, PDFs, videos) to customers.

---

## Tech Stack

| Layer | Choice |
| ------- | ------- |
| Backend | Node.js + Express |
| Database | PostgreSQL |
| ORM | Prisma |
| Frontend | React |
| Containerization | Docker + Docker Compose |
| CI | GitHub Actions |
| Backend Testing | Jest + Supertest |
| Frontend Testing | React Testing Library + Vitest |
| Auth | JWT + bcrypt |
| Email | Nodemailer (SMTP) |
| PDF | PDFKit |
| Real-time | Socket.io |
| File Uploads | Multer |

---

## Project Structure

```text
vinyl-store/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── seed.js
│   │   └── migrations/
│   ├── src/
│   │   ├── config/         # Prisma client singleton
│   │   ├── middlewares/    # Auth, validation, error handling
│   │   ├── modules/        # auth, products, cart, orders, invoices,
│   │   │                   # reviews, users, wishlist, deliveries, chat
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/              # Jest unit & integration tests
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/     # UI components (records, reviews, chat, layout)
│   │   ├── pages/          # Catalog, Profile, Cart, Checkout, Admin
│   │   ├── services/       # API clients (authenticatedFetch)
│   │   ├── hooks/          # useCart, useWishlist, useOrderReturns, catalogue
│   │   └── utils/          # Auth session, guest cart, formatting
│   ├── tests/              # Vitest + React Testing Library tests
│   └── package.json
├── docker-compose.yml
└── .github/
    └── workflows/
        └── ci.yml
```

---

## For Team Members — Local Setup

### 1. Clone

```bash
git clone <repo-url>
cd vinyl-store
```

### 2. Database

```bash
docker compose up -d
```

### 3. Backend

```bash
cd backend
npm install
cp .env.example .env
npx prisma@5 migrate dev
npx prisma@5 db seed
npm run dev
```

### 4. Frontend

```bash
cd ../frontend
npm install
npm run dev
```

Backend runs at: `http://localhost:3000`  
Frontend runs at: `http://localhost:5173`

### 5. Checks before a pull request

CI runs the same checks on every push and pull request.

```bash
cd backend
npm test               # Jest tests
npm run format:check   # Prettier style, run npm run format to fix it

cd ../frontend
npm run lint           # oxlint, errors fail CI
npm test               # Vitest tests
npm run build
```

> **Important:** Always run Prisma with `@5` — `npx prisma@5 migrate dev`, `npx prisma@5 db seed`. Bare `npx prisma` downloads the Prisma 8 RC and breaks these commands.

### Environment Variables (`backend/.env`)

```env
DATABASE_URL="postgresql://vinyl:vinyl_dev@localhost:5432/vinyl_store?schema=public"
JWT_SECRET=your_jwt_secret_here
PORT=3000
# 64 hex characters, see .env.example
DATA_ENCRYPTION_KEY=your_64_hex_key_here

# SMTP for invoice emails (Ethereal or Gmail App Password)
SMTP_HOST=smtp.ethereal.email
SMTP_PORT=587
SMTP_USER=your_username
SMTP_PASS=your_password
MAIL_FROM=your_username@ethereal.email
```

---

## Roles & Test Accounts

| Role | Email | Password |
| ------ | ------- | ---------- |
| Customer | `customer@vinylstore.test` | `Test1234!` |
| Sales Manager | `sales@vinylstore.test` | `Test1234!` |
| Product Manager | `product@vinylstore.test` | `Test1234!` |
| Support Agent | `support@vinylstore.test` | `Test1234!` |

---

## Team

| Name | Role |
| -------- | -------- |
| **Syeda Manaal Amir** | Scrum Master, Backend Developer |
| **Sedra Alyousef** | Product Owner, Backend Developer |
| **Ayesha Musharaf** | Backend Developer |
| **Rand M O Khaled** | Frontend Developer |
| **Khadija Gulieyva** | Frontend Developer |
| **Salma Tubail** | Frontend Developer |

---

## Development Workflow

- **Methodology:** Scrum, 2-week sprints with overlapping planning.
- **Branching:** `main` protected; feature branches `feature/<name>`; pull request required to merge.
- **Board:** Jira (project: Vinyl Store).
- **Definition of Done:**
  - PR reviewed by cross-review partner
  - Tests passing in CI
  - Acceptance criteria verified
  - No console errors
  - Works in local Docker
- **Testing:** Authors write unit tests for their own code (counts toward ≥25 tests/demo). A rotating QA person performs manual and integration testing and files bug reports.

---

## Usage of AI Tools

You are free to use AI, but paste the **Project Structure** to the AI first, plus:

- Stack: Node.js + Express + Prisma + PostgreSQL, JWT + bcrypt, Socket.io, Multer.
- Use Prisma Client only (no raw SQL).
- Follow controller/service/routes separation.
- Read `prisma/schema.prisma` before writing database-related code.

Don't accept AI-suggested folder changes unless discussed with the team first; the structure is team-agreed.

---

## License

Course project; not for distribution.
