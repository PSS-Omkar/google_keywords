# Keyword Generator Application

A full-stack application with separate frontend and backend services, each containerized with Docker.

## Project Structure

```
├── frontend/           # React frontend application
│   ├── src/           # Source code
│   ├── shared/        # Shared schemas and types
│   ├── Dockerfile     # Frontend Docker configuration
│   ├── docker-compose.yml # Frontend service orchestration
│   └── package.json   # Frontend dependencies
│
├── backend/           # Express.js backend API
│   ├── shared/        # Shared schemas and types
│   ├── Dockerfile     # Backend Docker configuration
│   ├── docker-compose.yml # Backend service orchestration (includes PostgreSQL)
│   └── package.json   # Backend dependencies
│
└── README.md         # This file
```

## Frontend

- **Technology**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS + Radix UI components
- **Port**: 3000

### Frontend Commands

```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Start with Docker
docker-compose up
```

## Backend

- **Technology**: Express.js + TypeScript
- **Database**: PostgreSQL (via Neon serverless or Docker)
- **ORM**: Drizzle ORM
- **Port**: 5000

### Backend Commands

```bash
cd backend

# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Start with Docker (includes PostgreSQL)
docker-compose up
```

## Docker Usage

Each service can be run independently with Docker:

### Frontend Only
```bash
cd frontend
docker-compose up
```

### Backend + Database
```bash
cd backend
docker-compose up
```

## Environment Variables

### Backend (.env)
```
DATABASE_URL=postgresql://username:password@localhost:5432/database_name
NODE_ENV=development
```

## Development Workflow

1. **Start Backend**: `cd backend && npm run dev`
2. **Start Frontend**: `cd frontend && npm run dev`
3. **Access Application**: http://localhost:3000
4. **API Endpoints**: http://localhost:5000/api

## Database Setup

The backend requires a PostgreSQL database. You can either:

1. **Use Docker**: `cd backend && docker-compose up` (includes PostgreSQL)
2. **Use Neon**: Connect to Neon serverless PostgreSQL via MCP integration
3. **Local PostgreSQL**: Install PostgreSQL locally and set DATABASE_URL

## Shared Code

Both frontend and backend have their own `shared/` directories containing:
- `schema.ts`: Database schemas and types
- `countries-languages.ts`: Country and language data

This ensures type safety and consistency across the application.
