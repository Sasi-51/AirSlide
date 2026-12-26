// With REDIS_URL, jobs go to BullMQ and worker.js runs them. Without it, they run one at a time in this process.
export async function redis() {
  const { default: IORedis } = await import('ioredis');
  return new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
}
export async function createQueue(handler) {
  if (!process.env.REDIS_URL) {
    let chain = Promise.resolve();
    return { local: true, add: async id => { chain = chain.then(() => handler(id)).catch(console.error); } };
  }
  const { Queue } = await import('bullmq');
  const q = new Queue('convert', { connection: await redis() });
  return { add: id => q.add('convert', { id }, { attempts: 2, backoff: { type: 'fixed', delay: 3000 }, removeOnComplete: true, removeOnFail: true }) };
}
