import mongoose from 'mongoose';

function isUnsupportedTransaction(error) {
  const message = String(error?.message || '');
  return message.includes('Transaction numbers are only allowed')
    || message.includes('replica set')
    || error?.code === 20;
}

export async function withOptionalTransaction(work) {
  const session = await mongoose.startSession();
  try {
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } catch (error) {
      if (process.env.NODE_ENV === 'production' || !isUnsupportedTransaction(error)) throw error;
      return await work(null);
    }
  } finally {
    await session.endSession();
  }
}
