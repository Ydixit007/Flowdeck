import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;

/** Vercel pauses idle servers, which kills open sockets silently: drop idle ones and give up on a dead one instead of hanging. */
export const SOCKET_LIMITS = { maxIdleTimeMS: 10_000, socketTimeoutMS: 15_000 };

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

// Cached across hot reloads in dev; Next re-evaluates modules per request otherwise.
const globalForMongoose = globalThis as unknown as { _mongoose?: MongooseCache };
const cache: MongooseCache = globalForMongoose._mongoose ?? { conn: null, promise: null };
globalForMongoose._mongoose = cache;

export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  if (!MONGODB_URI) throw new Error("MONGODB_URI is not set");
  if (!cache.promise) {
    cache.promise = mongoose.connect(MONGODB_URI, {
      // One lambda serves one request at a time, so a big pool just costs
      // handshakes. Keep it small and let the instance be reused.
      maxPoolSize: 5,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 8000,
      ...SOCKET_LIMITS,
      compressors: ["zstd"],
      // Indexes are managed by `npm run indexes`, not rebuilt on every cold start.
      autoIndex: false,
      dbName: "FlowDeck",
    });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}

/** True when the deployment supports multi-document transactions (replica set / mongos). */
export async function supportsTransactions(): Promise<boolean> {
  const conn = await connectDB();
  const client = conn.connection.db?.client as unknown as
    | { topology?: { description?: { type?: string } } }
    | undefined;
  const type = client?.topology?.description?.type;
  return type === "ReplicaSetWithPrimary" || type === "Sharded" || type === "LoadBalanced";
}
