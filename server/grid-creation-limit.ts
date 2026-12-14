import type { Store } from "./store.js";

type Reservation = { gridId: string; pending: boolean };
type Bucket = { expires: number; reservations: Set<Reservation> };

export function createGridCreationLimiter(store: Store) {
  const buckets = new Map<string, Bucket>();
  return (gridId: string, sessionId: string, ip: string | undefined) => {
    const now = Date.now();
    for (const [key, bucket] of buckets)
      if (bucket.expires <= now) buckets.delete(key);
    const keys = [`session:${sessionId}`, `ip:${ip}`];
    const selected = keys.map((key) => {
      const bucket = buckets.get(key);
      if (bucket) {
        for (const reservation of bucket.reservations)
          if (
            !reservation.pending &&
            store.get(reservation.gridId)?.interruption === "billing"
          )
            bucket.reservations.delete(reservation);
        if (bucket.reservations.size) return bucket;
        buckets.delete(key);
      }
      return { expires: now + 3600000, reservations: new Set<Reservation>() };
    });
    if (selected.some((bucket) => bucket.reservations.size >= 20)) return;
    const reservation: Reservation = { gridId, pending: true };
    selected.forEach((bucket, index) => {
      bucket.reservations.add(reservation);
      buckets.set(keys[index], bucket);
    });
    return (started: boolean) => {
      if (!reservation.pending) return;
      reservation.pending = false;
      if (started) return;
      selected.forEach((bucket, index) => {
        bucket.reservations.delete(reservation);
        if (!bucket.reservations.size && buckets.get(keys[index]) === bucket)
          buckets.delete(keys[index]);
      });
    };
  };
}
