import { vi } from "vitest";

// Pusher mock shared by the app tests: records every client created.
export class MockPusherFactory {
    static create(state) {
        return class MockPusher {
            constructor(key, options) {
                this.key = key;
                this.options = options;
                this.connected = true;
                this.subscribed = [];
                this.unsubscribed = [];
                this.channels = {};
                state.pushers.push(this);
            }
            subscribe(name) {
                this.subscribed.push(name);
                const handlers = {};
                const channel = {
                    handlers,
                    bind: vi.fn((event, fn) => { (handlers[event] ||= []).push(fn); }),
                    unbind_all: vi.fn(() => { for (const k of Object.keys(handlers)) delete handlers[k]; }),
                    emit: (event, data) => (handlers[event] || []).forEach((fn) => fn(data))
                };
                this.channels[name] = channel;
                return channel;
            }
            unsubscribe(name) { this.unsubscribed.push(name); }
            disconnect() { this.connected = false; }
        };
    }
}
