# Project Structure

```
src/
├── routes/                     # TanStack Router file-based routes
│   ├── __root.tsx              # Root layout, error boundary, 404 handling
│   └── index.tsx               # Main dashboard page (single-page app)
├── components/
│   ├── finance/                # Business components (feature-specific)
│   │   ├── SummaryCards.tsx    # Net worth + 5 summary metric cards
│   │   ├── CategorySection.tsx # Category block with tree CRUD + sorting
│   │   ├── AllItemsSection.tsx # Merged view of all items sorted by amount
│   │   ├── ExchangeRateSettings.tsx  # Exchange rate config dialog
│   │   └── ExportMenu.tsx     # Import/export (JSON, CSV, PDF)
│   └── ui/                    # shadcn/ui primitives (do not modify directly)
├── hooks/
│   └── use-mobile.tsx         # Responsive breakpoint hook
├── lib/
│   ├── finance-store.ts       # Core data model, tree logic, localStorage, hooks
│   ├── utils.ts               # General utilities (cn helper, etc.)
│   ├── error-capture.ts       # SSR error capture for Cloudflare Workers
│   └── error-page.ts          # Branded error page HTML
├── styles.css                 # Global styles, CSS variables, oklch design tokens
├── router.tsx                 # Router + QueryClient setup
├── server.ts                  # Cloudflare Workers entry (fetch handler)
├── start.ts                   # TanStack Start middleware config
└── routeTree.gen.ts           # Auto-generated route tree (DO NOT EDIT)
```

## Architecture Patterns

- **Single-page app**: Only one route (`/`). All logic lives in `index.tsx` and finance components.
- **Data layer**: `finance-store.ts` is the single source of truth. It exposes a `useFinance()` hook that provides items, rates, and CRUD operations. Data persists to localStorage.
- **Tree structure**: Items are stored flat (with `parentId` references). `buildTree()` reconstructs the hierarchy at render time. `calcItemTotal()` recursively sums children.
- **Component hierarchy**: `Index` → `SummaryCards` + `CategorySection[]` + `AllItemsSection`. Props flow down; callbacks flow up.
- **UI components**: `src/components/ui/` contains shadcn/ui components. These are copy-pasted from the shadcn registry and should not be modified for business logic.

## Key Files to Know

- `src/lib/finance-store.ts` — All data types, CRUD logic, tree operations, currency conversion, summarization
- `src/routes/index.tsx` — Main page that wires everything together
- `src/components/finance/CategorySection.tsx` — Most complex UI component (tree rendering, inline editing)
