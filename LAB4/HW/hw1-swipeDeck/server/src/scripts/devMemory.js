// Local development without installing MongoDB: a throwaway in-memory mongod,
// seeded with the deck, then the API on top. Data resets when this exits.
import { MongoMemoryServer } from "mongodb-memory-server";
import { seedCards } from "../seed.js";
import { start } from "../server.js";

try {
    const mongod = await MongoMemoryServer.create();
    await start({ uri: mongod.getUri("hen_ho_swipe_deck") });
    const count = await seedCards();
    console.log(`In-memory MongoDB ready, ${count} cards seeded.`);
} catch (error) {
    console.error("dev:memory failed:", error.message);
    process.exit(1);
}
