import type Pusher from 'pusher-js';
import { createPusherClient } from './pusher';

/**
 * One shared Pusher socket for every hook on the page (feed + match results),
 * reference-counted: two hooks opening their own connection would double the
 * socket count on matchday. The last release disconnects on the next task, so
 * an immediate re-acquire (React StrictMode's mount -> unmount -> mount, or a
 * remount) reuses the socket instead of closing it mid-handshake.
 */
let shared: { pusher: Pusher; users: number } | null = null;
let factory: () => Pusher | null = () => createPusherClient();

export interface PusherLease {
  pusher: Pusher;
  release(): void;
}

export function acquirePusher(): PusherLease | null {
  if (!shared) {
    const pusher = factory();
    if (!pusher) return null;
    shared = { pusher, users: 0 };
  }
  const entry = shared;
  entry.users += 1;
  let released = false;
  return {
    pusher: entry.pusher,
    release() {
      if (released) return;
      released = true;
      entry.users -= 1;
      if (entry.users === 0) {
        setTimeout(() => {
          if (entry.users > 0) return;
          entry.pusher.disconnect();
          if (shared === entry) shared = null;
        }, 0);
      }
    },
  };
}

/** Tests only: swap the client factory and drop any shared socket. */
export function setPusherFactoryForTests(next: () => Pusher | null): void {
  shared?.pusher.disconnect();
  shared = null;
  factory = next;
}
