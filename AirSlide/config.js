export function problems(env = process.env) {
  const out = [], need = k => env[k] || out.push(`${k} is required`);
  const url = (k, ok) => { if (env[k]) { try { if (!ok.includes(new URL(env[k]).protocol)) throw 0; } catch { out.push(`${k} must be a ${ok.join(' or ')} URL`); } } };
  const production = env.NODE_ENV === 'production';
  if (production) ['DATABASE_URL', 'REDIS_URL', 'S3_BUCKET', 'S3_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'].forEach(need);
  else if (!env.DATABASE_URL !== !env.S3_BUCKET) out.push('Set both DATABASE_URL and S3_BUCKET, or neither');
  else if (env.S3_BUCKET) ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'].forEach(need);
  url('DATABASE_URL', ['postgres:', 'postgresql:']); url('REDIS_URL', ['redis:', 'rediss:']); url('S3_ENDPOINT', ['https:', 'http:']); url('APP_URL', production ? ['https:'] : ['https:', 'http:']);
  return out;
}
export function assertConfig() {
  const p = problems();
  if (p.length) { console.error('Configuration error:\n- ' + p.join('\n- ')); process.exit(1); }
}
