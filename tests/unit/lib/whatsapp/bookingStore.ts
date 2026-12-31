// In-memory Booking model covering the calls inboundProcessing makes, with the
// real unique rule on idempotencyKey.
export function bookingStore(rows: any[]) {
  const test = (v: any, c: any) =>
    c && typeof c === 'object' && '$gte' in c ? v >= c.$gte
      : c && typeof c === 'object' && '$ne' in c ? !(Array.isArray(v) ? v.includes(c.$ne) : v === c.$ne)
        : v === c;
  const find = (q: any) => rows.filter((r) => Object.entries(q).every(([k, c]) => test(r[k], c)));
  const query = (v: any) => {
    const copy = v ? structuredClone(v) : null;
    const p: any = Promise.resolve(copy);
    p.lean = async () => copy;
    p.sort = () => p;
    return p;
  };
  return {
    findOne: (q: any) => query(find(q).at(-1)),
    findById: (id: string) => query(find({ _id: id })[0]),
    create: async (doc: any) => {
      if (rows.some((r) => r.idempotencyKey === doc.idempotencyKey)) throw Object.assign(new Error('dup'), { code: 11000 });
      const row = { status: 'new', createdAt: new Date(), ...doc, _id: `b${rows.length + 1}` };
      rows.push(row);
      return row;
    },
    updateOne: async (q: any, upd: any) => {
      const row = find(q)[0];
      if (!row) return { matchedCount: 0 };
      Object.assign(row, upd.$set);
      for (const [k, v] of Object.entries(upd.$push || {})) (row[k] ||= []).push(v);
      return { matchedCount: 1 };
    },
  };
}
