# Feature status — current source tree

Status labels are intentionally conservative. “Implemented” means code exists; it does not imply physical-device or production-environment verification.

## Implemented in the codebase

- Anonymous browser sessions and per-session document ownership.
- PDF upload/viewing, slide navigation, annotations/drawing, undo, slide overview, and offline reopen behavior.
- Office document conversion through a background BullMQ worker in production.
- PostgreSQL metadata and S3-compatible object storage in production.
- Redis-backed phone-remote sessions/pub-sub and one-time QR pairing.
- Gesture classifier/calibration code, keyboard/mouse controls, and browser-dependent voice command mapping.
- Conversion time/resource limits and a fail-closed Linux Landlock/seccomp sandbox.
- Redis-backed shared request limiting, hashed remote credentials, origin checks, and browser security headers.
- Render Blueprint for web, worker, Redis-compatible Key Value, PostgreSQL, and cleanup cron.

## Implemented but not physically/integration tested here

- Real phone QR scan and ongoing phone/laptop synchronization.
- Real webcam operation, camera selection, lighting calibration, and gesture accuracy in varied environments.
- Real microphone permission flow and speech recognition.
- S3-compatible provider behavior, Render service startup, migration execution, and worker conversion on the target host.
- Cross-instance WebSocket synchronization and Redis pub/sub.

## Not implemented / known product gaps

- React, TypeScript, Vite, Tailwind, and Framer Motion rewrite; the current UI is plain HTML/CSS/JavaScript.
- Full separate landing/dashboard/settings/help/privacy pages and light theme.
- Multipart uploads, multi-file queue, upload cancel, duplicate detection, and full upload progress workflow.
- Search, annotation export/share links, and robust offline annotation synchronization.
- Full set of advanced presenter/phone features (including battery/vibration and all phone layout controls).
- Lighthouse, browser compatibility matrix, and sustained load/performance testing.

See `DEVICE_TEST_CHECKLIST.md` and `TEST_REPORT.md` before describing any untested capability as verified.
