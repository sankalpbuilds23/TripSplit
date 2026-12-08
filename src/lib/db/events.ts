import { EventEmitter } from "events";

declare global {
  var __tripsplitEmitter: EventEmitter | undefined;
}

const emitter = globalThis.__tripsplitEmitter ?? new EventEmitter();
emitter.setMaxListeners(100);
globalThis.__tripsplitEmitter = emitter;

export function emitTripUpdate(tripId: string, reason: string): void {
  emitter.emit(`trip:${tripId}`, {
    tripId,
    reason,
    timestamp: new Date().toISOString(),
  });
}

export function subscribeTripUpdates(
  tripId: string,
  listener: (payload: { tripId: string; reason: string; timestamp: string }) => void
): () => void {
  const channel = `trip:${tripId}`;
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}
