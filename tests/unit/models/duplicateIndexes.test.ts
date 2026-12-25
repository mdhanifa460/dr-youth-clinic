import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import path from 'node:path';

// Mongoose warns "Duplicate schema index" at runtime when one index is
// declared twice (index: true on a field AND schema.index()). Catch it here.
const dir = path.resolve(__dirname, '../../../app/models');
const files = readdirSync(dir).filter((f) => /\.ts$/.test(f) && !f.endsWith('.d.ts'));

describe('model schemas', () => {
  it.each(files)('%s declares each index once', async (file) => {
    const mod = await import(path.join(dir, file));
    const models = Object.values(mod).filter((v: any) => v?.schema?.indexes && v?.modelName) as any[];
    for (const m of models) {
      const keys = m.schema.indexes().map(([fields]: [Record<string, unknown>]) => JSON.stringify(fields));
      const dupes = keys.filter((k: string, i: number) => keys.indexOf(k) !== i);
      expect(dupes, `${m.modelName} declares these indexes twice`).toEqual([]);
    }
  });
});
