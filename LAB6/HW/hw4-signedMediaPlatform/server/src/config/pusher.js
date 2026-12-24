import Pusher from "pusher";

const REQUIRED = ["PUSHER_APP_ID", "PUSHER_KEY", "PUSHER_SECRET", "PUSHER_CLUSTER"];

/** Server Pusher client from process.env; null (no broadcasting) if any value is missing. */
export function createPusher(env = process.env) {
    if (REQUIRED.some((name) => !env[name])) return null;
    const options = {
        appId: env.PUSHER_APP_ID,
        key: env.PUSHER_KEY,
        secret: env.PUSHER_SECRET,
        cluster: env.PUSHER_CLUSTER,
        useTLS: true
    };
    if (env.PUSHER_HOST) {
        options.host = env.PUSHER_HOST;
        if (env.PUSHER_PORT) options.port = env.PUSHER_PORT;
        options.useTLS = env.PUSHER_USE_TLS === "true";
    }
    return new Pusher(options);
}

export const FEED_CHANNEL = "evidence-feed";
