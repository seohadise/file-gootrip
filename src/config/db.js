import mongoose from "mongoose";

let userIndexRepair = null;

// Older databases have a NON-sparse unique index on users.username (and sometimes
// users.email). Users who sign up with only a phone number have no username, so
// MongoDB stores them as null and the second new user fails with:
//   E11000 duplicate key error ... index: username_1 dup key: { username: null }
// Rebuild those indexes as "unique + sparse" exactly like models/User.js defines
// them, and remove stored null/"" values (a sparse index still indexes null).
// This runs once per server start and does nothing when the indexes are correct.
const repairUserIndexes = async () => {
    const users = mongoose.connection.db.collection("users");

    let indexes;
    try {
        indexes = await users.indexes();
    } catch (error) {
        if (error?.codeName === "NamespaceNotFound") return; // no users yet
        throw error;
    }

    for (const field of ["username", "email"]) {
        const name = `${field}_1`;

        await users.updateMany(
            { $or: [{ [field]: { $type: "null" } }, { [field]: "" }] },
            { $unset: { [field]: "" } }
        );

        const index = indexes.find((item) => item.name === name);
        if (index && index.unique && !index.sparse && !index.partialFilterExpression) {
            await users.dropIndex(name);
            await users.createIndex({ [field]: 1 }, { name, unique: true, sparse: true });
            console.log(`[db] Rebuilt users.${name} as a sparse unique index.`);
        }
    }
};

const connectDB = async () => {
    try {
        if (mongoose.connection.readyState !== 1) {
            await mongoose.connect(process.env.MONGODB_URI);
        }

        if (!userIndexRepair) {
            userIndexRepair = repairUserIndexes().catch((error) => {
                console.error("[db] Could not repair users indexes:", error.message);
            });
        }
        await userIndexRepair;
    } catch (error) {
        console.error("MongoDB connection error:", error.message);
        if (/auth/i.test(error?.message || "")) {
            console.error("[db] Check the username/password (and authSource) inside MONGODB_URI in the .env file.");
        }
    }
};

export default connectDB;
