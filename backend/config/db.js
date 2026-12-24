const mongoose = require('mongoose');
const config = require('./env');

let replicaSetSupported = null;

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(config.mongoUri, {
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 5000
    });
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
