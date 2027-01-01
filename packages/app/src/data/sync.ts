import { gone, saved } from "./database.ts";
import type { Saved } from "./saved.ts";
import { pack, type Trace, unpack } from "./trace.ts";
import { read, write, type Written } from "./written.ts";

/** Asks the server of the accounts for something, as the one who is signed in. */
export type Ask = <Answer>(method: string, path: string, body?: object) => Promise<Answer>;
/** What the server refuses, and would refuse again. */
export class Refusal extends Error {}

/** What the server tells of a hike without its trace. */
interface News {
  id: string;
  version: number;
  changed: number;
  removed: boolean;
}

const pathOf = (id: string) => `/hikes/${encodeURIComponent(id)}`;
/** A trace without the heart rate. */
const plain = (trace: Trace) =>
  pack(unpack(trace).map((part) => part.map((point) => ({ ...point, heart: undefined }))));

/** One hike that is refused must not hold the others back. */
const unlessRefused = <Answer>(answer: Promise<Answer>) =>
  answer.catch((error) => {
    if (error instanceof Refusal) return null;
    throw error;
  });

/** Reads a hike of the account. One that is damaged is left there. */
function open({ changed, hike }: { changed: number; hike: Written }) {
  try {
    return { changed, hike: read(hike) };
  } catch {
    throw new Refusal();
  }
}

const waitingFor = (me: string) =>
  saved.filter(({ sent, owner }) => !sent && (!owner || owner === me));
const goneFrom = (me: string) => gone.filter(({ owner }) => owner === me);
/** How many changes the account of someone does not have yet. */
export const countWaiting = async (me: string) =>
  (await waitingFor(me).count()) + (await goneFrom(me).count());

/** Whether what the account has of a hike is newer than what is here. */
function isNewer(changed: number, me: string, here?: Saved) {
  if (!here) return true;
  // The hike of someone else gives way once their own account has it.
  if (here.owner && here.owner !== me) return !!here.sent;
  // The server corrects the clock of a device that is ahead.
  return here.sent ? here.changed !== changed : (here.changed ?? here.made) < changed;
}

/**
 * Makes this device and the account of someone the same, the last change of each hike winning.
 * `version` is what this device knows of the account already, and what it knows now comes back.
 */
export async function sync(
  ask: Ask,
  me: string,
  version: number,
  sendsHeart: boolean,
): Promise<number> {
  for (const { id, changed } of await goneFrom(me).toArray()) {
    await unlessRefused(ask("DELETE", pathOf(id), { changed }));
    // It may have been saved and removed again meanwhile.
    await gone
      .where({ id })
      .and((now) => now.changed === changed)
      .delete();
  }

  for (const hike of await waitingFor(me).toArray()) {
    const { id, changed = hike.made } = hike;
    const trace = sendsHeart ? hike.trace : plain(hike.trace);
    const body = { changed, heart: sendsHeart, hike: write({ ...hike, trace }) };
    if (!(await unlessRefused(ask("PUT", pathOf(id), body)))) continue;
    await saved.where({ id }).modify((now) => {
      now.owner = me;
      // It may have changed again meanwhile.
      now.sent = (now.changed ?? now.made) === changed;
    });
  }

  for (const news of await ask<News[]>("GET", `/hikes?since=${version}`)) {
    const { id, changed, removed } = news;
    const here = await saved.get(id);
    if (isNewer(changed, me, here) && !(await gone.get(id))) {
      if (removed) {
        if (!here?.owner || here.owner === me) await saved.delete(id);
      } else {
        const whole = await unlessRefused(
          ask<{ changed: number; hike: Written }>("GET", pathOf(id)).then(open),
        );
        if (whole) await keep(me, whole.changed, whole.hike, here);
      }
    }
    version = news.version;
  }
  return version;
}

/** Keeps a hike of the account, with the heart rate that was not sent and is still here. */
async function keep(owner: string, changed: number, hike: Saved, here?: Saved) {
  const isSame = here && String(plain(here.trace)) === String(hike.trace);
  const trace = isSame ? here.trace : hike.trace;
  await saved.put({ ...hike, trace, changed, owner, sent: true });
}

/** Sends all the hikes of someone again. */
export const sendAgain = (me: string) =>
  saved.filter(({ owner }) => owner === me).modify({ sent: false, changed: Date.now() });

/** Leaves the hikes of an account that is no more to the one who uses this device. */
export async function release(me: string) {
  await goneFrom(me).delete();
  await saved
    .filter(({ owner }) => owner === me)
    .modify((hike) => {
      delete hike.owner;
      hike.sent = false;
    });
}
