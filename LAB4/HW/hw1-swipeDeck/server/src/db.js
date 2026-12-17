import mongoose from "mongoose";

// Mongoose 8: promise-only API (no callbacks, no legacy connect options).
mongoose.set("strictQuery", true);

export async function connectDB(uri) {
    if (typeof uri !== "string" || uri.trim() === "") {
        throw new Error("MONGODB_URI is not set");
    }
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    // Build the unique indexes before the first request relies on them.
    await mongoose.connection.syncIndexes();
    return mongoose.connection;
}

export async function disconnectDB() {
    await mongoose.disconnect();
}
