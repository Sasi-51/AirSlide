# AirSlide — Render deployment guide

This project is deployed as a Render Blueprint. The production configuration uses a web service, a background conversion worker, Redis-compatible Key Value, PostgreSQL, a cleanup cron job, and a private S3-compatible object bucket. A persistent external object store is required for production; the local filesystem fallback is for development only.

## 1. Prepare the repository in GitHub (browser only)

1. Sign in to GitHub and create a new **private** repository named `AirSlide`.
2. Open the repository's **Add file → Upload files** page.
3. Open the extracted `AirSlide` project folder on your computer and upload its contents (including `render.yaml`, `Dockerfile`, `package.json`, `prisma/`, and `public/`). Do not upload `node_modules`, `.env`, credentials, or ZIP files inside the repository.
4. Commit the upload to the repository's default branch. No local Git installation or Git commands are required.

## 2. Prepare private object storage

Create a private S3-compatible bucket (AWS S3 or Cloudflare R2 are supported by the AWS SDK configuration). Create an access key restricted to that bucket and the required object operations. Do not make the bucket public. Keep the access key secret; never put it in GitHub or a frontend file.

For Cloudflare R2, use the account's S3 API endpoint and region `auto`. For AWS S3, leave `S3_ENDPOINT` empty and use the bucket's actual region.

## 3. Create the Render services

1. In Render, choose **New → Blueprint** and connect the private GitHub repository.
2. Select the repository and apply the Blueprint from `render.yaml`.
3. Add the secret values requested by Render for `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY`. If using R2 or another S3-compatible provider, add `S3_ENDPOINT` as a service environment variable.
4. The app uses Render’s `RENDER_EXTERNAL_URL` automatically to construct QR links. If you use a custom domain or need an override, set `APP_URL` to the exact public HTTPS origin and redeploy.
5. Confirm that the web service, worker, Key Value, PostgreSQL database, and cleanup cron job all show healthy/started states.

The Blueprint runs `npx prisma migrate deploy` as the web service's pre-deploy command. Migrations are not created automatically at application startup. Do not manually create the `documents` table on a fresh database.

## 4. Required production settings

| Setting | Required value |
|---|---|
| `DATABASE_URL` | Supplied by the Blueprint's PostgreSQL database |
| `REDIS_URL` | Supplied by the Blueprint's Key Value service |
| `S3_BUCKET` | Private bucket name |
| `S3_REGION` | `auto` for R2, otherwise actual bucket region |
| `AWS_ACCESS_KEY_ID` | Restricted object-storage access key |
| `AWS_SECRET_ACCESS_KEY` | Secret for that key |
| `APP_URL` | Optional exact public HTTPS origin override; Render URL is used by default |
| `S3_ENDPOINT` | Optional provider S3 endpoint; omit for AWS S3 |

Optional: `DOCUMENT_TTL_HOURS` defaults to 48, `MAX_UPLOAD_SIZE` defaults to 52428800 bytes (50 MiB), and `CONVERSION_TIMEOUT` defaults to 120 seconds.

## 5. Verify the deployment

1. Open `https://YOUR-HOST/api/health`; it should return a basic liveness response.
2. Open `https://YOUR-HOST/api/ready`; it should return HTTP 200 with storage and Redis ready.
3. Upload a small PDF and verify it appears only in the same anonymous browser session.
4. Upload a small PPTX and verify the worker log reports conversion activity and the resulting PDF opens.
5. Start a remote session, scan its QR code with a phone camera, and verify next/previous controls.
6. Test the webcam, microphone, phone pairing, and reconnect behavior on real devices. These require physical-device validation and are not proven by server-side tests.

## 6. Important operating constraints

- Keep the S3 bucket private and use a bucket-scoped key.
- Production mode always requires PostgreSQL, Redis, and S3-compatible storage; local-storage fallback cannot be enabled by an environment override.
- Do not run multiple web instances until you have verified shared Redis sessions, shared rate limiting, and cross-instance WebSocket pub/sub in your own Render environment.
- The conversion sandbox uses Linux kernel security features (Landlock/seccomp) and resource limits. It is not a separate VM. If the host cannot apply the sandbox, conversion must fail safely; do not disable the sandbox.
- Render services, PostgreSQL, Key Value, and external object storage may incur charges. This is not a promise of zero-cost hosting.
- A successful Blueprint apply is not a security certification. Review logs, dependency advisories, backups, retention, and access policies before handling sensitive documents.

## 7. Troubleshooting

- **Web service exits at startup:** check all required production variables and the storage startup probe.
- **`/api/ready` returns 503:** inspect PostgreSQL, Redis, and S3 credentials/network access.
- **PPTX conversion fails:** inspect the worker logs for missing LibreOffice or unavailable Landlock/seccomp support. Do not remove the sandbox.
- **Phone cannot pair:** ensure `APP_URL` is the exact HTTPS public origin and that the phone can reach `/ws` over WSS.
- **Migration reports a schema conflict:** back up and inspect the database before taking action. Do not drop or replace an existing database without confirming its contents.
