import { useState } from "react";
import { ask } from "../account/ask.ts";
import type { Person as Found } from "../data/people.ts";
import { useI18n } from "../i18n.ts";
import { accountOf, changeAccount, useStore } from "../store.ts";
import { Button } from "../ui/button.tsx";
import { Face } from "../ui/face.tsx";
import { Input } from "../ui/input.tsx";
import { useAnswer } from "../useAnswer.ts";
import { PanelHead } from "./PanelHead.tsx";
import { Person } from "./Person.tsx";
import { Profile } from "../account/Profile.tsx";

/** Pause in the typing before people are searched, in milliseconds. */
const PAUSE = 400;

/** The friends of the user, those who ask to be, and the profile of the one that is opened. */
export function Friends() {
  const { t } = useI18n();
  const account = useStore(accountOf);
  const person = useStore((state) => state.person);
  if (account && person) return <Person key={person} handle={person} />;
  return (
    <>
      <PanelHead title={t.friends} />
      {account && (
        <div className="grid gap-4 p-edge">
          {account.handle ? <People /> : <Profile account={account} />}
        </div>
      )}
    </>
  );
}

/** Someone, whose profile opens. */
const PersonButton = ({ person: { handle, picture } }: { person: Found }) => (
  <Button
    variant="ghost"
    size="row"
    className="-mx-2 w-auto min-w-0 flex-1"
    onClick={() => useStore.setState({ person: handle })}
  >
    <Face picture={picture} className="size-8" />
    <span className="truncate">{handle}</span>
  </Button>
);

const PersonList = ({ title, people }: { title?: string; people: Found[] }) =>
  !!people.length && (
    <section>
      {title && <h3 className="pb-1 font-semibold">{title}</h3>}
      <ul>
        {people.map((person) => (
          <li key={person.handle} className="flex">
            <PersonButton person={person} />
          </li>
        ))}
      </ul>
    </section>
  );

/** The friends, or those that a search finds. */
function People() {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const start = query.trim().toLowerCase();
  const friends = useAnswer(async () => {
    const all = await ask<Required<Found>[]>("GET", "/friends");
    changeAccount({ waiting: all.filter(({ bond }) => bond === "asking").length });
    return all;
  }, []);
  const found = useAnswer(
    !!start && (() => ask<Found[]>("GET", `/people?start=${encodeURIComponent(start)}`)),
    [start],
    { pause: PAUSE, keep: true },
  );
  const those = (bond: Found["bond"]) => friends?.filter((person) => person.bond === bond) ?? [];
  const failed = (start ? found : friends) === null;
  return (
    <div className="grid gap-4">
      <Input
        type="search"
        value={query}
        placeholder={t.findPeople}
        aria-label={t.findPeople}
        autoCapitalize="none"
        onChange={({ target }) => setQuery(target.value)}
      />
      {failed && <p className="text-muted-foreground">{t.accountFailed}</p>}
      {start ? (
        <>
          <PersonList people={found ?? []} />
          {found?.length === 0 && <p className="text-muted-foreground">{t.nobody}</p>}
        </>
      ) : (
        <>
          <PersonList title={t.asking} people={those("asking")} />
          <PersonList title={t.friends} people={those("friends")} />
          <PersonList title={t.asked} people={those("asked")} />
          {friends?.length === 0 && <p className="text-muted-foreground">{t.noFriends}</p>}
        </>
      )}
    </div>
  );
}
