# TaskFlow Backend API

Production-ready TypeScript REST API built with **Node.js**, **Express.js**, **MongoDB**, and **Mongoose** for the TaskFlow Next.js frontend.

## Tech Stack

- **Runtime & Framework**: Node.js, Express.js, TypeScript (`strict: true`)
- **Database**: MongoDB with Mongoose (indexed schemas & aggregation pipelines)
- **Authentication**: JWT access tokens + rotating HttpOnly refresh tokens (`bcrypt` / `bcryptjs` password hashing)
- **Validation & Security**: Zod schemas, Helmet, CORS allowlist, `express-rate-limit`, recursive NoSQL operator sanitization, ObjectId validation, resource-level RBAC
- **Logging**: Pino structured JSON logger with automatic secret redaction
- **Testing**: Vitest + Supertest against isolated MongoDB test database

## Getting Started

### 1. Install Dependencies

```bash
cd backend
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and replace placeholder JWT secrets with strong random values:

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/taskflow
JWT_ACCESS_SECRET=replace_with_secure_access_secret_at_least_32_chars
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=replace_with_another_secure_refresh_secret_at_least_32_chars
JWT_REFRESH_EXPIRES_IN=7d
FRONTEND_URL=http://localhost:3000
BCRYPT_SALT_ROUNDS=12
```

### 3. Run Development Server

Ensure MongoDB is running locally (`mongodb://127.0.0.1:27017`), then start the backend:

```bash
npm run dev
```

The API listens on `http://localhost:5000` (health endpoint: `GET http://localhost:5000/api/health`).

### 4. Build & Production Start

```bash
npm run build
npm start
```

## Verification & Testing

```bash
npm run typecheck   # TypeScript compiler check
npm run lint        # ESLint static analysis
npm test            # Vitest + Supertest integration & security tests
```

> Tests connect to an isolated local `taskflow_test` database (`mongodb://127.0.0.1:27017/taskflow_test`) and wipe test collections between specs.

## API Documentation

All endpoints return structured JSON responses:

- **Success**: `{ "success": true, "message": "...", "data": ..., "pagination": ... }`
- **Error**: `{ "success": false, "message": "...", "code": "...", "errors": [...] }`

### Authentication (`/api/auth`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new `team_member` account (ignores client role input) |
| `POST` | `/api/auth/login` | Public | Authenticate user, issue JWT access token & HttpOnly refresh cookie |
| `POST` | `/api/auth/logout` | Public/Auth | Revoke refresh token & clear auth cookies |
| `GET` | `/api/auth/me` | Authenticated | Return current authenticated user |
| `POST` | `/api/auth/refresh` | Cookie/Body | Rotate refresh token and issue a new access token |
| `POST` | `/api/auth/forgot-password` | Public | Generate password reset token |
| `POST` | `/api/auth/reset-password` | Public | Reset password with valid token |
| `POST` | `/api/auth/change-password` | Authenticated | Update password for signed-in user |

### Projects (`/api/projects`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/projects` | Admin, PM | Create a project and record activity |
| `GET` | `/api/projects` | Authenticated | List accessible projects (`page`, `limit`, `search`, `status`, `managerId`, `sortBy`) |
| `GET` | `/api/projects/:id` | Project Member / Admin | Get project details, counts, completion %, tasks, and recent activities |
| `PUT` / `PATCH` | `/api/projects/:id` | Admin / Owner / Manager | Update project details and team members |
| `DELETE` | `/api/projects/:id` | Admin / Owner PM | Delete project and cascade associated tasks & comments |
| `POST` | `/api/projects/:id/members` | Admin / Owner / Manager | Add members to project |
| `DELETE` | `/api/projects/:id/members/:userId` | Admin / Owner / Manager | Remove member from project |
| `GET` | `/api/projects/:id/tasks` | Project Member / Admin | List tasks belonging to project |
| `GET` | `/api/projects/:id/activities` | Project Member / Admin | List project activity history |

### Tasks (`/api/tasks`)

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/tasks` | Project Member / Admin | Create task, validate project & assignee membership, notify assignee |
| `GET` | `/api/tasks` | Authenticated | Filter, search, sort, and paginate accessible tasks |
| `GET` | `/api/tasks/my-tasks` | Authenticated | List tasks assigned to the current user |
| `GET` | `/api/tasks/overdue` | Authenticated | List overdue incomplete tasks |
| `GET` | `/api/tasks/upcoming` | Authenticated | List tasks due within the next 7 days |
| `GET` | `/api/tasks/:id` | Task/Project Access | Get task details, comments, and activity timeline |
| `PUT` / `PATCH` | `/api/tasks/:id` | Permitted User | Update task fields and log status/priority/deadline history |
| `PATCH` | `/api/tasks/:id/status` | Permitted User | Transition task status (`todo`, `pending`, `in_progress`, `completed`) |
| `DELETE` | `/api/tasks/:id` | Admin / Project Manager | Delete task and associated comments/activities |

### Comments, Activities, Dashboard, Users & Notifications

- **Comments**: `GET /api/tasks/:taskId/comments`, `POST /api/tasks/:taskId/comments`, `DELETE /api/tasks/:taskId/comments/:commentId`, `PUT/PATCH /api/comments/:commentId`, `DELETE /api/comments/:commentId`
- **Activities**: `GET /api/activities`, `GET /api/projects/:id/activities`, `GET /api/tasks/:id/activities`
- **Dashboard**: `GET /api/dashboard/stats`, `GET /api/dashboard/analytics`, `GET /api/dashboard/task-analytics`, `GET /api/dashboard/activities`, `GET /api/dashboard/recent-activities`, `GET /api/dashboard/my-tasks`
- **Users**: `GET /api/users`, `GET /api/users/profile`, `PUT/PATCH /api/users/profile`, `POST/PATCH /api/users/profile/avatar`, `GET/PATCH /api/users/preferences`, `GET /api/users/:id`, `GET /api/users/:id/tasks`, `GET /api/users/:id/projects`, `PATCH /api/users/:id/role`, `PATCH /api/users/:id/status`
- **Notifications**: `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read`, `DELETE /api/notifications/:id`
