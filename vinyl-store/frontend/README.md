# Vinyl Store frontend

React 19 + Vite storefront and staff panel for the CS 308 vinyl store. Setup, environment and team notes are in the main README at the repository root.

## Scripts

```bash
npm install
npm run dev        # http://localhost:5173, the backend must run on http://localhost:3000
npm run lint       # oxlint, rules in .oxlintrc.json
npm test           # Vitest + React Testing Library
npm run build      # production build in dist/
```

## Layout

- `src/pages/`: one file per page, including the staff panel pages
- `src/components/`: shared parts such as the header, chat, records and reviews
- `src/services/`: API calls to the backend
- `src/hooks/` and `src/utils/`: shared state and helpers
- `src/styles/`: CSS, one file per area
- `tests/`: tests, in the same folders as the code they cover
