import { CHALLENGE_START } from '../src/domain.mjs';

// The October 2026 garden stays untouched in Firestore as an archive.
export const OCTOBER_GARDEN = '82491a2cc44319d6807ae8e9867f388d';
// Garden of the November 29 – December 11, 2026 challenge: fresh results, meals and jokers.
export const COMMON_GARDEN = '8eccd17b5ab5e36880c38620bc9029ae';

// The destination is fixed server-side; browsers cannot request or create another garden.
// The server creates this one garden once, with the agreed start date, if it does not exist yet.
export async function commonGarden(db, clock = () => new Date()) {
  const ref = db.doc(`rooms/${COMMON_GARDEN}`);
  if (!(await ref.get()).exists) {
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).exists) return;
      tx.set(ref, { startDate: CHALLENGE_START, creatorUid: 'server', createdAt: clock() });
    });
  }
  return { roomId: COMMON_GARDEN };
}
