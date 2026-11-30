/**
 * The store's half of account deletion (accountDeletion.ts), on its own so `store.ts` can name it
 * without importing the route module (which imports the store).
 */

/** Counts per table, for the response and the audit line. Never anything that names anyone. */
export type ErasedCounts = Record<string, number>;

export interface AccountDeletionStore {
  /** Subscription ids that will charge again. Ended and already-ending ones are not listed. */
  renewingSubscriptions(uid: string, now: number): Promise<string[]>;
  /** One transaction. Idempotent: a second run finds nothing left and still answers. */
  erase(uid: string, now: number): Promise<ErasedCounts>;
}
