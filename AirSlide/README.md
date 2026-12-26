# AirSlide

AirSlide is a browser-based presentation viewer with optional hand-gesture, voice, keyboard, mouse, and QR phone-remote controls. Login is not required; an anonymous browser cookie scopes each visitor's documents.

## Local development

Requirements: Node.js 20+, Python 3, and LibreOffice for Office-document conversion.

```bash
npm install
npm start
```

Open `http://localhost:3000`. For a local-only setup the application can use its filesystem fallback. Production must use PostgreSQL, Redis, and private S3-compatible object storage.

## Render deployment

Follow [`RENDER_DEPLOYMENT_GUIDE.md`](RENDER_DEPLOYMENT_GUIDE.md). It uses GitHub's browser upload workflow, so a local Git installation is not required. The Render Blueprint provisions the web service, conversion worker, Key Value, PostgreSQL, and cleanup cron job. Configure private S3-compatible storage and all required secrets in Render; never commit credentials.

## Security and privacy

See [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) for the source-level hardening performed and the limitations still requiring independent validation. Anonymous sessions are not user accounts: clearing browser cookies loses access to that browser's documents. Office conversion runs in a kernel-restricted sandbox, not a separate virtual machine. Keep the S3 bucket private.

## Controls

| Input | Action |
|---|---|
| Keyboard / clicker | Navigate slides with supported keyboard keys |
| Mouse / touch | Use viewer controls and annotations |
| Webcam (optional) | Calibrated hand gestures |
| Phone (optional) | Scan the temporary QR code to control the presentation |
| Voice (optional) | Browser-supported speech recognition |

Camera and microphone permissions are optional; the viewer remains usable without them. Voice recognition availability and processing depend on the browser.

## Verification and known limitations

See [`FEATURE_STATUS.md`](FEATURE_STATUS.md), [`TEST_REPORT.md`](TEST_REPORT.md), and [`DEVICE_TEST_CHECKLIST.md`](DEVICE_TEST_CHECKLIST.md). The current frontend is plain HTML/CSS/JavaScript, not React/TypeScript. Real webcam, microphone, phone-device, Docker, and live Render checks must be performed on the target devices/platform; do not infer that they passed from source inspection.
