# Architecture

Processing Workspace is organized as an npm workspaces monorepo:

- `packages/shared`: Shared TypeScript domain types, enums, order state machine, Zod request/query schemas, integer-cent monetary math (`money.ts`), and formatting utilities (`format.ts`).
- `apps/api`: NestJS modular monolith exposing `/api/v1/*`, Swagger UI at `/docs`, and Socket.IO WebSocket gateway at `/ws`.
- `apps/web`: React 18 + Vite + Tailwind CSS + Radix UI + TanStack Query/Table + Zustand + Recharts desktop-first operational terminal.
- `storage/`: Local disk file storage partitioned into `orders/`, `disputes/`, `comments/`, and `temporary/` behind a `StorageProvider` interface (`LocalStorageService`) ready for future S3 migration.
