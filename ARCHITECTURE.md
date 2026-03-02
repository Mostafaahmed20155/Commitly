# Commitly — System Architecture

## System Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          Commitly Production Architecture                        │
└─────────────────────────────────────────────────────────────────────────────┘

 ┌──────────────┐   HTTPS    ┌──────────────────────────────────────────────┐
 │   Browser    │ ────────►  │           Nginx Reverse Proxy                │
 │  (Next.js)   │            │    Rate limiting | TLS termination           │
 └──────────────┘            └─────────────────┬────────────────────────────┘
                                                │
                           ┌────────────────────┴──────────────────────┐
                           │                                           │
                    ┌──────▼──────┐                          ┌────────▼──────┐
                    │  Next.js    │                          │   NestJS API  │
                    │  (Web App)  │  ─── REST/Bearer JWT ──► │   (port 3001) │
                    │  port 3000  │                          │               │
                    └─────────────┘                          └───────┬───────┘
                                                                     │
                     ┌───────────────────────────────────────────────┤
                     │               │               │               │
              ┌──────▼──────┐ ┌──────▼──────┐ ┌─────▼──────┐ ┌─────▼──────┐
              │ PostgreSQL  │ │    Redis    │ │  S3/MinIO  │ │  OpenAI    │
              │ (Primary DB)│ │(Queue+Cache)│ │(Transcripts│ │  GPT-4o    │
              └──────┬──────┘ └──────┬──────┘ │  at rest)  │ │            │
                     │               │        └────────────┘ └────────────┘
                     │        ┌──────▼──────┐
                     │        │  BullMQ     │
                     │        │  Workers    │
                     │        │             │
                     │        │ ┌─────────┐ │ ──────► OpenAI
                     │        │ │AI Extrac│ │
                     │        │ ├─────────┤ │ ──────► Asana API
                     │        │ │Asana Psh│ │
                     │        │ ├─────────┤ │ ──────► SendGrid
                     │        │ │Reminders│ │
                     │        │ └─────────┘ │
                     │        └─────────────┘
                     │
              ┌──────▼──────────────────────────────────────┐
              │              External Integrations          │
              │   Google OAuth │ Google Calendar │ Zoom     │
              │   Asana OAuth  │ SendGrid                   │
              └─────────────────────────────────────────────┘
```

## Folder Structure

```
amee/
├── apps/
│   ├── api/                         # NestJS Backend
│   │   ├── prisma/
│   │   │   └── schema.prisma        # Full DB schema (8 models)
│   │   ├── src/
│   │   │   ├── main.ts              # Bootstrap (Helmet, CORS, Swagger)
│   │   │   ├── app.module.ts        # Root module
│   │   │   ├── config/
│   │   │   │   └── configuration.ts # Typed env + Joi validation
│   │   │   ├── database/
│   │   │   │   ├── prisma.service.ts
│   │   │   │   └── prisma.module.ts
│   │   │   ├── common/
│   │   │   │   ├── decorators/      # @CurrentUser, @Roles, @Public
│   │   │   │   ├── guards/          # JwtAuthGuard, RolesGuard
│   │   │   │   ├── interceptors/    # LoggingInterceptor
│   │   │   │   └── filters/         # GlobalExceptionFilter
│   │   │   ├── shared/
│   │   │   │   ├── encryption/      # AES-256-GCM service
│   │   │   │   ├── storage/         # S3 abstraction
│   │   │   │   ├── queue/           # BullMQ module + queue names
│   │   │   │   └── email/           # SendGrid email service
│   │   │   ├── modules/
│   │   │   │   ├── auth/            # Google OAuth + JWT strategies
│   │   │   │   ├── meetings/        # Meeting CRUD + transcript ingest
│   │   │   │   ├── action-items/    # Confirmation workflow
│   │   │   │   ├── ai/              # OpenAI extraction service
│   │   │   │   │   ├── ai.service.ts
│   │   │   │   │   ├── prompts/     # Versioned prompts
│   │   │   │   │   └── types/       # ExtractionInput/Result types
│   │   │   │   ├── integrations/
│   │   │   │   │   ├── asana/       # OAuth + task creation
│   │   │   │   │   ├── google/      # Calendar API
│   │   │   │   │   └── zoom/        # Webhook + transcript
│   │   │   │   ├── dashboard/       # Analytics queries
│   │   │   │   └── admin/           # Admin panel
│   │   │   ├── workers/
│   │   │   │   ├── ai-extraction.worker.ts
│   │   │   │   ├── asana-push.worker.ts
│   │   │   │   └── reminder.worker.ts
│   │   │   └── health/              # /health endpoint
│   │   ├── Dockerfile
│   │   └── package.json
│   └── web/                         # Next.js Frontend
│       ├── src/
│       │   ├── app/
│       │   │   ├── (auth)/login/    # Login page
│       │   │   ├── auth/callback/   # Token handler
│       │   │   └── (dashboard)/
│       │   │       ├── layout.tsx   # Sidebar layout
│       │   │       ├── dashboard/   # Metrics dashboard
│       │   │       ├── meetings/    # Meeting list + detail
│       │   │       └── action-items/ # Confirmation workflow UI
│       │   ├── lib/
│       │   │   └── api-client.ts    # Axios singleton + token injection
│       │   └── types/
│       │       └── index.ts         # Shared TypeScript types
│       ├── Dockerfile
│       └── package.json
├── infrastructure/
│   ├── nginx/nginx.conf             # Reverse proxy + rate limiting
│   └── postgres/init.sql            # DB extensions
├── docker-compose.yml               # Local dev infrastructure
├── docker-compose.prod.yml          # Production deploy
├── .env.example                     # All required environment variables
└── package.json                     # Monorepo root (npm workspaces)
```

## Database Schema

```
organizations (id, name, slug, domain, botEnabled, dataRetentionDays)
    │
    ├── users (id, orgId, email, name, googleId, role, notifyPreferences)
    │       └── audit_logs (userId, orgId, action, resourceType, metadata)
    │
    ├── meetings (id, orgId, organizerId, externalId, source, status,
    │            title, startTime, endTime, attendees[], botJoined)
    │       └── transcripts (id, meetingId, status, s3Key,
    │                        speakerSegments[], wordCount, duration)
    │               └── action_items (id, orgId, meetingId, transcriptId,
    │                                 title, assigneeId, deadline, status,
    │                                 confidenceScore, promptVersion,
    │                                 transcriptReference, asanaTaskId)
    │                       └── reminders (id, userId, actionItemId,
    │                                      type, status, scheduledFor)
    │
    └── integrations (id, orgId, type, status,
                      accessTokenEnc, refreshTokenEnc, tokenExpiresAt)
```

## REST API Design

All routes prefixed with `/api/v1`. Protected with JWT Bearer unless `@Public()`.

### Authentication
| Method | Path | Description |
|--------|------|-------------|
| GET | `/auth/google` | Initiate Google OAuth |
| GET | `/auth/google/callback` | OAuth callback → redirect to web |
| POST | `/auth/refresh` | Refresh access token |
| GET | `/auth/me` | Get current user |
| POST | `/auth/logout` | Logout |

### Meetings
| Method | Path | Description |
|--------|------|-------------|
| GET | `/meetings` | List with pagination |
| POST | `/meetings` | Create meeting record |
| GET | `/meetings/:id` | Get with action items |
| POST | `/meetings/:id/transcript` | Ingest transcript → triggers AI extraction |
| DELETE | `/meetings/:id` | Soft delete |

### Action Items
| Method | Path | Description |
|--------|------|-------------|
| GET | `/action-items` | List with filters (status, meeting, assignee, deadline) |
| GET | `/action-items/:id` | Get single item |
| POST | `/action-items/:id/approve` | Approve (with optional edits) |
| POST | `/action-items/:id/reject` | Reject |
| POST | `/action-items/bulk` | Bulk approve/reject |
| POST | `/action-items/:id/push-to-asana` | Sync to Asana |
| DELETE | `/action-items/:id` | Soft delete |

### Dashboard
| Method | Path | Description |
|--------|------|-------------|
| GET | `/dashboard` | Metrics (open, overdue, completion rate, by-owner) |
| GET | `/dashboard/meetings/:id/tasks` | Tasks for a meeting |

### Integrations
| Method | Path | Description |
|--------|------|-------------|
| GET | `/integrations/asana/connect` | Start Asana OAuth |
| GET | `/integrations/asana/callback` | OAuth callback |
| GET | `/integrations/asana/projects` | List projects |
| DELETE | `/integrations/asana/disconnect` | Revoke |

### Health
| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Liveness + DB check |

## Background Job Design

```
Queue: ai-extraction
  Job: extract-action-items
  Payload: { transcriptId, meetingId, organizationId }
  Flow: load segments → AiService.extractActionItems() → createMany(ActionItem)
  Retry: 3x exponential backoff
  On fail: transcript.status = FAILED

Queue: asana-push
  Job: push-to-asana
  Payload: { actionItemId, organizationId, asanaProjectGid }
  Flow: AsanaService.createTask() → update actionItem (PUSHED)
  Retry: 3x exponential backoff
  On fail: actionItem.status = PUSH_FAILED

Queue: reminders
  Jobs: daily-digest | due-tomorrow | overdue
  Scheduled by: ReminderScheduler (cron)
    - daily-digest: cron 0 8 * * *    (8 AM UTC)
    - due-tomorrow: cron 0 18 * * *   (6 PM UTC)
    - overdue:      cron 0 9 * * 1-5  (9 AM UTC weekdays)
  Fan-out: 1 cron job → N per-user jobs (one per active user)
  Process: query tasks → send email → record Reminder row
```

## AI Service Design

```
AiService.extractActionItems(input: ExtractionInput): ExtractionResult

Prompt version: v2.1.0 (versioned in extraction.prompt.ts)

Input:
  - meetingTitle, meetingDate
  - attendees: [{ name, email }]
  - segments: [{ speaker, startMs, endMs, text }]

Processing:
  1. Truncate transcript if > 120,000 chars (preserve start + end)
  2. Call OpenAI GPT-4o with temperature=0.1, response_format=json_object
  3. Parse + validate JSON response
  4. Filter items with confidence < 0.5
  5. Resolve relative deadlines ("next Friday" → ISO date)

Output per item:
  - title, description, assigneeName, assigneeEmail
  - deadline (ISO), confidence (0-1), transcriptReference (direct quote)

Retry: exponential backoff (1s, 2s, 4s) on rate-limit or 5xx
Error types: retryable (429, 5xx, network) vs non-retryable (4xx, invalid JSON)
```

## Security Implementation

1. **Token encryption**: AES-256-GCM (IV per encrypt, auth tag verification)
   - All Asana/Google/Zoom OAuth tokens encrypted before DB storage

2. **JWT**: Short-lived access tokens (7d) + refresh tokens (30d)
   - Frontend stores in JS memory + sessionStorage (not localStorage)

3. **Multi-tenant isolation**: Every DB query includes `organizationId`
   - `PrismaService.withoutDeleted()` helper for soft-delete awareness
   - Guards verify resource ownership before mutation

4. **Rate limiting**: ThrottlerModule (100 req/min general, 10/min auth)
   - Nginx-level rate limiting for additional protection

5. **Validation**: `class-validator` with `whitelist: true, forbidNonWhitelisted: true`

6. **S3 encryption**: `ServerSideEncryption: 'AES256'` on all uploads

7. **RBAC**: ADMIN/MEMBER roles via `@Roles()` decorator + `RolesGuard`

8. **Audit logs**: All sensitive operations recorded with userId, action, resourceId

## DevOps Strategy

### Local Development
```bash
docker-compose up -d          # Start Postgres + Redis + MinIO
npm install                    # Install all workspace deps
cd apps/api && npx prisma migrate dev  # Run migrations
npm run dev                    # Start both API and Web concurrently
```

### Production Deployment
1. Build Docker images: `docker-compose -f docker-compose.prod.yml build`
2. Set all env vars (see `.env.example`)
3. Run migrations: `docker-compose exec api npx prisma migrate deploy`
4. Deploy: `docker-compose -f docker-compose.prod.yml up -d`
5. Scale API: `docker-compose scale api=3`

### Scaling Strategy
- **API**: Stateless NestJS, scale horizontally behind Nginx
- **Workers**: BullMQ workers are independent — scale separately
- **Database**: Read replicas for dashboard queries (future)
- **Queue**: Redis Cluster for high-throughput (future)
- **CDN**: Next.js static assets behind CDN

## Step-by-Step Build Plan

### Phase 1: Foundation (Day 1)
- [ ] `npm install` in root to install all dependencies
- [ ] Copy `.env.example` to `.env` and fill in values
- [ ] `docker-compose up -d` to start infrastructure
- [ ] `cd apps/api && npx prisma migrate dev --name init`
- [ ] Verify API starts: `cd apps/api && npm run dev`
- [ ] Verify web starts: `cd apps/web && npm run dev`

### Phase 2: Auth & Organizations (Day 1-2)
- [ ] Set up Google OAuth credentials in Google Cloud Console
- [ ] Test `/auth/google` → callback → JWT
- [ ] Verify org creation on first login
- [ ] Test `/auth/me`

### Phase 3: Zoom + Transcript Ingest (Day 2-3)
- [ ] Add Zoom webhook handler for meeting.ended events
- [ ] Implement transcript retrieval from Zoom API
- [ ] Test `POST /meetings/:id/transcript`
- [ ] Verify AI extraction job runs

### Phase 4: Asana Integration (Day 3-4)
- [ ] Create Asana app in developer console
- [ ] Test OAuth flow
- [ ] Test task creation from approved action item

### Phase 5: Reminder Engine (Day 4)
- [ ] Set up SendGrid account and verify domain
- [ ] Test reminder cron jobs manually
- [ ] Verify email delivery

### Phase 6: Frontend Polish (Day 5-7)
- [ ] Connect all API calls in frontend
- [ ] Add meeting detail page
- [ ] Add settings/integrations page
- [ ] Add admin panel

### Phase 7: Production Readiness
- [ ] Set up SSL certificates in `infrastructure/nginx/ssl/`
- [ ] Configure production environment variables
- [ ] Run `docker-compose -f docker-compose.prod.yml up -d`
- [ ] Set up monitoring (Sentry DSN in .env)
- [ ] Configure backup for PostgreSQL volume

## Future Integrations

The architecture is designed for extension:
- **Jira**: Add `integrations/jira/` module following Asana pattern
- **Slack**: Add `integrations/slack/` for real-time notifications
- **Microsoft Teams**: Add meeting bot integration
- **Webhooks**: Add outbound webhook system for custom integrations

Each integration follows: OAuth module → service with encrypted token storage → action item push adapter.
