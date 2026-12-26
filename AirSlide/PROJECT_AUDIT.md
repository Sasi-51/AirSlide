# Project audit — AirSlide

This audit supersedes earlier notes that described sessions as memory-only or conversion as synchronous. Current production architecture uses PostgreSQL metadata, S3-compatible object storage, Redis-backed remote sessions/rate limiting, a BullMQ conversion queue, and a separate worker.

## Current architecture

- Node.js 22 / Express API and static browser frontend.
- PostgreSQL document metadata, S3-compatible source/PDF objects.
- Redis for BullMQ, phone-remote session state/pub-sub, one-time pairing claims, and shared rate limiting.
- Separate conversion worker using LibreOffice and a Linux Landlock/seccomp sandbox with resource/time limits.
- Render Blueprint for web, worker, Key Value, PostgreSQL, and cleanup cron services.

## Confirmed in this source revision

- All JavaScript files pass `node --check`.
- Python sandbox and browser-test helper files pass Python syntax compilation.
- Focused Node smoke tests for local rate limiting, production Origin rejection, and secure cookie attributes pass.

## Not confirmed in this environment

- Full `npm ci` and complete automated test suite (dependency installation timed out).
- Docker image build, Prisma migration execution against PostgreSQL, live Redis/S3 integration, or Render deployment.
- Real webcam, microphone, QR phone pairing, and multi-instance tests.
- Formal security/penetration test or independent dependency audit.

See `FEATURE_STATUS.md`, `SECURITY_AUDIT.md`, and `RENDER_DEPLOYMENT_GUIDE.md` for detailed limits and deployment steps.
