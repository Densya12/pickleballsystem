import { describe, expect, it } from 'vitest';
import { requireLoopback } from '../../../qa/tournament/guard.mjs';
describe('T6 load target guard', () => {
  it.each(['https://pilaball.com', 'https://localhost:3106', 'http://localhost.evil.test', 'http://127.0.0.1.evil.test', 'http://user:password@localhost:3106'])('denies %s before traffic', url => expect(() => requireLoopback(url)).toThrow());
  it.each(['http://localhost:3106', 'http://127.0.0.1:54321', 'http://[::1]:3106'])('permits loopback %s', url => expect(() => requireLoopback(url)).not.toThrow());
});

import { percentile } from '../../../qa/tournament/metrics.mjs';
it('reports nearest-rank percentiles without mutating raw samples', () => { const samples = [50, 10, 40, 20, 30]; expect(percentile(samples, .5)).toBe(30); expect(percentile(samples, .95)).toBe(50); expect(percentile([], .5)).toBeNull(); expect(percentile([12.345], .95)).toBe(12.35); expect(samples).toEqual([50, 10, 40, 20, 30]); });
