import { gone, saved } from "./database.ts";
import { pack, type Trace, unpack } from "./trace.ts";
import { read, write, type Written } from "./written.ts";

/** Asks the server of the accounts for something, as the one who is signed in. */
export type Ask = <Answer>(method: string, path: string, body?: object) => Promise<Answer>;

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

/**
 * Makes this device and the account the same, the last change of each hike winning. `version` is
 * what this device knows of the account already, and what it knows now comes back.
 */
export async function sync(ask: Ask, version: number, sendsHeart: boolean): Promise<number> {
  for (const { id, changed } of await gone.toArray()) {
    await ask("DELETE", pathOf(id), { changed });
    // It may have been saved and removed again meanwhile.
    await gone
      .where({ id })
      .and((now) => now.changed === changed)
      .delete();
  }

  for (const hike of await saved.filter(({ sent }) => !sent).toArray()) {
    const { id, changed = hike.made } = hike;
    const trace = sendsHeart ? hike.trace : plain(hike.trace);
    await ask("PUT", pathOf(id), { changed, hike: write({ ...hike, trace }) });
    // It may have changed again meanwhile.
    await saved.where({ id }).modify((now) => {
      if ((now.changed ?? now.made) === changed) now.sent = true;
    });
  }

  for (const news of await ask<News[]>("GET", `/hikes?since=${version}`)) {
    const { id, changed, removed } = news;
    const here = await saved.get(id);
    const isOlder = !here || (here.changed ?? here.made) < changed;
    if (removed) {
      if (isOlder) await saved.delete(id);
    } else if (isOlder && !(await gone.get(id))) {
      const whole = await ask<{ changed: number; hike: Written }>("GET", pathOf(id));
      const hike = read(whole.hike);
      // The heart rate that was not sent is still here.
      const isSame = here && String(plain(here.trace)) === String(hike.trace);
      await saved.put({
        ...hike,
        ...(isSame && { trace: here.trace }),
        changed: whole.changed,
        sent: true,
      });
    }
    version = news.version;
  }
  return version;
}
