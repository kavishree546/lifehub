const mongoose = require('mongoose');
const dns = require('dns');
const config = require('./env');

let replicaSetSupported = null;

const resolveSrvWithTimeout = (hostname, timeoutMs = 3000) =>
  Promise.race([
    dns.promises.resolveSrv(`_mongodb._tcp.${hostname}`),
    new Promise((_, reject) => setTimeout(() => reject(new Error(`SRV DNS timeout after ${timeoutMs}ms`)), timeoutMs))
  ]);

const connectDB = async () => {
  const options = {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 5000
  };

  let targetUri = config.mongoUri;

  // Fast-path SRV reachability check on Windows/restricted networks so local dev doesn't hang
  if (targetUri.startsWith('mongodb+srv://') && !config.isProd) {
    const match = targetUri.match(/^mongodb\+srv:\/\/[^@]+@([^/?]+)/);
    const host = match ? match[1] : null;
    if (host) {
      try {
        await resolveSrvWithTimeout(host, 2500);
      } catch (srvErr) {
        console.warn(`[DB] Default DNS SRV failed (${srvErr.message}). Trying public DNS (8.8.8.8, 1.1.1.1)...`);
        try {
          dns.setServers(['8.8.8.8', '1.1.1.1']);
          await resolveSrvWithTimeout(host, 2500);
        } catch (publicErr) {
          console.warn(`[DB] Atlas SRV unreachable (${publicErr.message}). Falling back to local MongoDB for dev.`);
          targetUri = 'mongodb://127.0.0.1:27017/lifehub-ai';
        }
      }
    }
  }

  try {
    const conn = await mongoose.connect(targetUri, options);
    console.log(`MongoDB Connected: ${conn.connection.host}`);

    // Detect whether MongoDB runs as a replica set (required for multi-document ACID transactions).
    try {
      const hello = await conn.connection.db.admin().command({ hello: 1 });
      replicaSetSupported = Boolean(hello.setName || hello.msg === 'isdbgrid');
      console.log(`MongoDB ACID multi-doc transactions: ${replicaSetSupported ? 'ENABLED (Replica Set)' : 'STANDALONE (atomic single-doc fallback)'}`);
    } catch {
      replicaSetSupported = false;
    }
    return conn;
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    process.exit(1);
  }
};

/**
 * Helper to execute an operation inside a MongoDB ACID transaction when supported,
 * gracefully falling back on standalone local mongod (error code 20).
 */
const withOptionalTransaction = async (work) => {
  if (!replicaSetSupported) {
    return work(null);
  }
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    if (err.code === 20 || /Transaction numbers are only allowed/.test(err.message)) {
      replicaSetSupported = false;
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

const isReplicaSet = () => Boolean(replicaSetSupported);

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.withOptionalTransaction = withOptionalTransaction;
module.exports.isReplicaSet = isReplicaSet;
