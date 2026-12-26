
export function problems(env = process.env) {
  const out = [];
  const production = env.NODE_ENV === 'production';
  const demo = production && env.AIRSLIDE_DEMO_MODE === 'true';

  const need = k => { if (!env[k]) out.push(`${k} is required`); };
  const url = (k, protocols) => {
    if (!env[k]) return;
    try {
      if (!protocols.includes(new URL(env[k]).protocol)) throw new Error();
    } catch {
      out.push(`${k} must be a valid URL`);
    }
  };

  if (production && !demo) {
    ['DATABASE_URL', 'REDIS_URL', 'S3_BUCKET', 'S3_REGION',
     'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'].forEach(need);
  } else if (demo) {
    if (['DATABASE_URL', 'REDIS_URL', 'S3_BUCKET', 'S3_REGION',
         'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'].some(k => env[k])) {
      out.push('Demo mode cannot use database, Redis or S3 settings');
    }
  } else if (!!env.DATABASE_URL !== !!env.S3_BUCKET) {
    out.push('Set both DATABASE_URL and S3_BUCKET, or neither');
  }

  url('DATABASE_URL', ['postgres:', 'postgresql:']);
  url('REDIS_URL', ['redis:', 'rediss:']);
  url('S3_ENDPOINT', ['https:', 'http:']);
  url('APP_URL', production ? ['https:'] : ['https:', 'http:']);

  return out;
}

export function assertConfig() {
  const errors = problems();
  if (errors.length) {
    console.error('Configuration error:', errors.join('; '));
    process.exit(1);
  }

  if (process.env.AIRSLIDE_DEMO_MODE === 'true') {
    console.warn('FREE DEMO MODE: storage and sessions are temporary.');
  }
}
