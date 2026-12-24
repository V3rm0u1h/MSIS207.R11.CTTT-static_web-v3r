import type Pusher from 'pusher-js';

type Handler = (data: unknown) => void;

/** In-memory stand-in for a pusher-js client: records lifecycle calls, lets tests emit events. */
export class FakePusher {
  readonly channels = new Map<string, Map<string, Set<Handler>>>();
  readonly calls: string[] = [];

  subscribe(name: string) {
    this.calls.push(`subscribe:${name}`);
    const events = this.channels.get(name) ?? new Map<string, Set<Handler>>();
    this.channels.set(name, events);
    return {
      bind: (event: string, handler: Handler) => {
        const set = events.get(event) ?? new Set<Handler>();
        set.add(handler);
        events.set(event, set);
      },
      unbind_all: () => {
        this.calls.push(`unbind_all:${name}`);
        events.clear();
      },
    };
  }

  unsubscribe(name: string) {
    this.calls.push(`unsubscribe:${name}`);
    this.channels.delete(name);
  }

  disconnect() {
    this.calls.push('disconnect');
  }

  emit(channel: string, event: string, data: unknown) {
    for (const handler of this.channels.get(channel)?.get(event) ?? []) handler(data);
  }

  listeners(channel: string, event: string): number {
    return this.channels.get(channel)?.get(event)?.size ?? 0;
  }

  asPusher(): Pusher {
    return this as unknown as Pusher;
  }
}
