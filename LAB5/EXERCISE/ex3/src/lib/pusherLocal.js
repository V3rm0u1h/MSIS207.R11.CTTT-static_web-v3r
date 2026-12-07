// Development-only stand-in for the `pusher-js` import, enabled by a Vite
// alias when VITE_PUSHER_HOST is set (see vite.config.js). It keeps the
// useRealtimeRoom hook verbatim (`new Pusher(key, { cluster })`) while
// pointing the client at the local Pusher-protocol server.
import PusherBase from "pusher-js/dist/web/pusher.js";

const host = import.meta.env.VITE_PUSHER_HOST;
const port = Number(import.meta.env.VITE_PUSHER_PORT) || 6001;

export default class Pusher extends PusherBase {
    constructor(key, options = {}) {
        super(key, {
            ...options,
            wsHost: host,
            wsPort: port,
            forceTLS: false,
            enabledTransports: ["ws"],
            disableStats: true
        });
    }
}
