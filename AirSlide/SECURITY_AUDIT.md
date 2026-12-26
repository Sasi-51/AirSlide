# AirSlide security review — engineering notes

Review type: source-code hardening review. This is not an independent penetration test, formal threat-model sign-off, or security certification.

## Changes made in this revision

- Production request throttling now uses a shared Redis sorted-set sliding window, so limits are not reset independently on each web instance. Client IPs are SHA-256 hashed before being used in Redis keys. The limiter fails closed with HTTP 503 if Redis is unavailable in production.
- Presenter, QR pairing, and paired-phone credentials are stored as SHA-256 hashes rather than plaintext values. Credential comparisons use `timingSafeEqual`; QR claims remain one-time through Redis `SET NX`.
- Production state-changing HTTP requests require a same-host HTTPS `Origin`; cross-origin and malformed origins are rejected.
- Production WebSocket handshakes require a same-host HTTPS origin.
- Added HSTS, frame denial, same-origin resource policy, no-referrer, MIME-sniffing protection, a restrictive CSP, and camera/microphone Permissions Policy.
- Anonymous session cookies are HttpOnly, SameSite=Strict, path-scoped, and Secure in production.
- S3 object uploads now stream from disk instead of buffering the complete file in application memory.
- Document API responses no longer expose the internal anonymous-owner hash.
- Uploaded display names are reduced to a basename and control characters are removed.

## Security controls present in the project

- Per-owner document access checks return not-found for documents owned by another anonymous session.
- Upload size/count limits and extension/signature checks.
- Background conversion with timeout/resource controls and Linux Landlock/seccomp restrictions; the sandbox is not a separate VM.
- Private object storage and database metadata in production; production startup rejects missing core storage/queue settings.
- QR pairing TTL, one-time claim, WebSocket origin validation, payload limit, command allowlist, sequence/replay checks, and remote command rate cap.

## Remaining risks / validation required

- Anonymous ownership is based on a browser cookie. It is not an account system; clearing/loss of the cookie loses access, and anyone who steals the cookie may impersonate that anonymous session.
- The conversion sandbox is kernel-enforced but shares the host kernel; it is not equivalent to a dedicated VM or hardened disposable container.
- The project still needs an external penetration test, dependency vulnerability scan, and review of the deployed Render/S3 IAM policies and network exposure.
- The WebSocket/Redis behavior needs a two-web-instance integration test before horizontal scaling.
- The browser frontend is currently plain JavaScript/HTML/CSS, not the planned React/TypeScript application. Several product features remain listed in `FEATURE_STATUS.md` as unimplemented or not physically tested.
- Webcam, phone QR scanning, microphone permissions, and real-device synchronization have not been verified on physical devices in this environment.
- Docker image build and live Render deployment have not been performed in this environment.

Do not treat this file as proof that the application is “very secure” or production-certified. It records source-level changes and outstanding verification work.
