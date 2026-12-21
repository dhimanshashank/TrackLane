import { Redis } from "ioredis";

// Redis only holds rate-limit counters. So fail quickly when it is down, instead of making a
// login wait for it.
export function createRedis(url: string, onError: (error: Error) => void) {
  const redis = new Redis(url, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 2000,
  });
  // Without a listener, every failed reconnect is reported as an unhandled error.
  redis.on("error", onError);
  return redis;
}
