# Tech Stack

## Core

- **Framework**: TanStack Start (React 19 + SSR)
- **Router**: TanStack Router (file-based routing, auto-generated route tree)
- **Build**: Vite 7
- **Language**: TypeScript 5.8 (strict)
- **Package Manager**: Bun
- **Deployment**: Cloudflare Workers (via Wrangler + @cloudflare/vite-plugin)

## UI & Styling

- **CSS**: Tailwind CSS v4 (with @tailwindcss/vite plugin, oklch color space)
- **Components**: shadcn/ui (Radix primitives + class-variance-authority)
- **Icons**: lucide-react
- **Charts**: recharts
- **Animations**: tw-animate-css
- **Dark mode**: CSS variables

## State & Data

- **State**: React hooks + localStorage (no external state library)
- **Forms**: react-hook-form + zod validation
- **Data fetching**: @tanstack/react-query

## Code Quality

- **Linting**: ESLint 9 (flat config) + typescript-eslint + react-hooks + react-refresh
- **Formatting**: Prettier (printWidth: 100, semi: true, double quotes, trailing commas)
- **Import aliases**: `@/` maps to `src/` (via vite-tsconfig-paths)

## Commands

```bash
# Install dependencies
bun install

# Development server
bun run dev

# Production build
bun run build

# Preview production build locally
bun run preview

# Deploy to Cloudflare Workers
npx wrangler deploy

# Lint
bun run lint

# Format
bun run format
```

## Conventions

- Use double quotes for strings (Prettier enforced)
- Trailing commas everywhere (Prettier enforced)
- Max line width: 100 characters
- Use `@/` path alias for all src imports
- SSR-safe code: guard browser APIs with `typeof window === "undefined"` checks
- Route files use `createFileRoute` from TanStack Router
- `routeTree.gen.ts` is auto-generated — do not edit manually
