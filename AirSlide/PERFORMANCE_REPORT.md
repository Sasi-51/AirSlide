# Performance report, 26 December 2026
One server in a development container with local Redis, PostgreSQL and a simulated S3. Load generator on the same machine. Tiny one-object PDF. These are not Render figures.
| Test | Result |
|---|---|
| List documents, 2000 requests, 50 concurrent | 692/s, p50 66.7 ms, p95 116.2 ms, 0 errors |
| Download, 2000 requests, 50 concurrent | 224/s, p50 217.4 ms, p95 282.9 ms, 0 errors |
| Phone command relay, 100 commands | p50 0.8 ms, p95 1.0 ms |
Not measured: large files, conversion under load, rendering, webcam FPS, memory, Lighthouse.
