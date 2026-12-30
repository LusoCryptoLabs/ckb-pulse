// Gives the badges an app awards, with ckb-sorus. The app says who earned what; this finds what is on the chain already,
// makes the collection when it is missing, and issues the rest. One owner gets one badge of a collection, whatever
// happens half way: the chain is asked first, and the package leaves out who has one when it builds the transaction.
// Plain JavaScript with no dependency of its own, so any app can take the file as it is: Hold'em Bulls uses it too.

const MOST = 32; // badges in one transaction

export class Awards {
  /** `sorus` and `signer` from ckb-sorus and CCC. The signer is the organizer; or it is the issuer that the lock hash
   *  `organizer` named, and then it only issues in collections that are there. `describe(kind, detail)` says what a badge is:
   *  { name, max, about, picture }. An award with its own `content` (32 bytes) carries that instead of the picture. The name is written on the chain: another name is another collection. */
  constructor({ sorus, signer, describe, organizer = null }) {
    Object.assign(this, { sorus, signer, describe, organizer });
  }

  /** What of this list is on the chain already, and what is missing, by collection. */
  async #sort(awards) {
    const me = this.organizer ?? (await this.signer.getRecommendedAddressObj()).script.hash();
    const mine = await this.sorus.collections(me);
    const groups = new Map();
    for (const a of awards) {
      const key = JSON.stringify([a.kind, a.detail ?? ""]);
      if (!groups.has(key)) groups.set(key, { what: this.describe(a.kind, a.detail ?? ""), list: [] });
      groups.get(key).list.push(a);
    }
    const done = [], missing = [];
    for (const { what, list } of groups.values()) {
      const collection = mine.find((c) => c.organizer === me && (what.id ? c.id === what.id : c.name === what.name)) ?? null;
      const has = new Map();
      // the first one counts, and a burned one too: whoever burned a badge is not given it again
      if (collection) for (const b of await this.sorus.badgesIn(collection.id)) if (!has.has(b.owner)) has.set(b.owner, b.number);
      const left = [];
      for (const a of list) {
        const owner = a.owner.toLowerCase(), number = has.get(owner);
        if (number === undefined) left.push({ ...a, owner });
        else done.push({ id: a.id, collection: collection.id, number, hash: (await this.sorus.history(collection.id, number))[0]?.hash ?? null });
      }
      if (left.length) missing.push({ what, collection, left });
    }
    return { done, missing };
  }

  /** The transaction that gives the next badges of one collection, not signed. */
  #draft({ what, collection, left }) {
    if (!collection && this.organizer) throw Object.assign(new Error(`the organizer has not made the collection ${what.name}`), { code: "not-found" });
    const owners = [...new Set(left.map((a) => a.owner))].slice(0, MOST);
    const own = new Map([...left].reverse().map((a) => [a.owner, a.content]));
    const to = owners.map((owner) => (own.get(owner) ? { to: owner, content: own.get(owner) } : { to: owner, picture: what.picture }));
    return {
      owners,
      draft: collection
        ? this.sorus.issue(this.signer, collection.id, to, { once: true })
        // bound: it stays with who earned it, who can only burn it
        : this.sorus.create(this.signer, { name: what.name, max: what.max, about: what.about, bound: true, issue: to }),
    };
  }

  /** Signs each transaction and has a node run the scripts. Sends nothing. */
  async rehearse(awards) {
    const { done, missing } = await this.#sort(awards), would = [];
    for (const m of missing) {
      const { owners, draft } = this.#draft(m), r = await draft.check();
      would.push({ name: m.what.name, creates: !m.collection, owners, fee: r.fee, cycles: r.cycles, bytes: r.tx.toBytes().length });
    }
    return { done, would };
  }

  /** Gives what is missing, one transaction for each collection, and returns what is in a block: [{ id, collection,
   *  number, hash }]. Lists over 32 go on in the next call. One collection that fails does not stop the others: `failed`. */
  async give(awards) {
    const { done, missing } = await this.#sort(awards), failed = [];
    for (const m of missing) {
      try {
        const { owners, draft } = this.#draft(m);
        const r = await draft.send();
        const numbers = new Map(r.issued ? r.issued.map((x) => [x.owner, x.number]) : owners.map((o, i) => [o, r.numbers[i]]));
        for (const a of m.left) if (numbers.has(a.owner)) done.push({ id: a.id, collection: r.collection, number: numbers.get(a.owner), hash: r.hash });
      } catch (error) {
        failed.push({ name: m.what.name, error });
        // sent, and nobody knows yet whether it entered: the next one would take the same cells
        if (error?.code === "pending") break;
      }
    }
    return { done, failed };
  }
}
