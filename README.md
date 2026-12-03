# AfforDating

Full-stack dating & social discovery platform with React Native mobile client, Node.js + Express + Socket.IO API, PostgreSQL + PostGIS, Redis + BullMQ, on-device MediaPipe + LiteRT biometric liveness verification, and a Next.js RBAC Admin Console.

## Project Structure

```text
AfforDating/
├── frontend/          # React Native + Expo + TypeScript (Mobile App)
├── backend/           # Node.js + Express + Socket.IO (Central API & Business Logic)
├── admin/             # Next.js + TypeScript + Tailwind (Admin Web Panel)
├── database/          # PostgreSQL + PostGIS schemas & migrations
├── shared/            # Shared TypeScript contracts & constants
├── docs/              # Project documentation & Master Workflow Book PDF
├── infrastructure/    # Docker & Render deployment configuration
├── render.yaml        # Render Blueprint (backend web service)
├── .gitignore
└── README.md
```

## Quick Commands

- **Mobile App (`frontend/`):** `cd frontend && npx expo start`
- **Backend API (`backend/`):** `cd backend && npm start`
- **Admin Web Console (`admin/`):** `cd admin && npm run dev`
