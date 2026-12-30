// What a linked wallet holds in plain CKB, for the account page. Reads only, one answer kept a minute for each wallet.
const PLAIN = { scriptLenRange: [0, 1], outputDataLenRange: [0, 1] } // no type script and no data
const late = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('late')), ms) })]).finally(() => clearTimeout(t)) }

/** `of(lock)` answers { free } in shannons, as text, or throws: a wallet that could not be read is never one with nothing. */
export function balances({ client, fresh = 60e3, wait = 12e3, most = 4, queue = 40, people = 500, clock = Date.now }) {
  const kept = new Map(), going = new Map(), line = []
  let busy = 0
  const turn = async (read) => {
    if (busy < most) busy++
    else { if (line.length >= queue) throw new Error('busy'); await new Promise((ok) => line.push(ok)) }
    try { return await read() } finally { const next = line.shift(); if (next) next(); else busy-- }
  }
  const read = async (lock) => ({ free: String(await late(client.getCellsCapacity({ script: lock, scriptType: 'lock', scriptSearchMode: 'exact', filter: PLAIN }), wait)), at: clock() })
  return {
    async of(lock) {
      const id = lock.hash(), k = kept.get(id)
      if (k && clock() - k.at < fresh) return k
      if (!going.has(id)) going.set(id, turn(() => read(lock)).then((v) => { kept.delete(id); kept.set(id, v); if (kept.size > people) kept.delete(kept.keys().next().value); return v }).finally(() => going.delete(id)))
      return going.get(id)
    },
    forget: (owner) => kept.delete(owner),
  }
}
