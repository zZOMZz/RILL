import { describe, expect, it } from 'vitest';
import { runTaskPool } from '../src/core/task-pool';

describe('task pool', () => {
  it('never runs more tasks than the configured concurrency', async () => {
    let active = 0;
    let peakActive = 0;
    const results = await runTaskPool({
      items: Array.from({ length: 12 }, (_, index) => index),
      concurrency: 4,
      run: async (value) => {
        active += 1;
        peakActive = Math.max(peakActive, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        active -= 1;
        return value * 2;
      },
    });

    expect(peakActive).toBe(4);
    expect(results.map(({ value }) => value)).toEqual(
      Array.from({ length: 12 }, (_, index) => index * 2),
    );
  });

  it('does not claim new tasks after the pool is stopped', async () => {
    let stopped = false;
    const started: number[] = [];
    const results = await runTaskPool({
      items: [0, 1, 2, 3],
      concurrency: 2,
      shouldStop: () => stopped,
      run: async (value) => {
        started.push(value);
        stopped = true;
        return value;
      },
    });

    expect(started).toEqual([0]);
    expect(results).toEqual([{ index: 0, value: 0 }]);
  });

  it('waits for active peers before rejecting a failed worker', async () => {
    let releasePeer!: () => void;
    const peer = new Promise<void>((resolve) => { releasePeer = resolve; });
    const failure = new Error('One worker failed');
    let peerFinished = false;
    let settled = false;
    const pending = runTaskPool({
      items: [0, 1], concurrency: 2,
      run: async (value) => {
        if (value === 0) throw failure;
        await peer;
        peerFinished = true;
        return value;
      },
    }).then(
      () => { settled = true; return undefined; },
      (error: unknown) => { settled = true; return error; },
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(peerFinished).toBe(false);
    releasePeer();
    expect(await pending).toBe(failure);
    expect(peerFinished).toBe(true);
  });

  it.each([
    { items: 0, concurrency: 3 },
    { items: 1, concurrency: 4 },
    { items: 3, concurrency: 1 },
    { items: 5, concurrency: 5 },
  ])('runs every item exactly once ($items items, concurrency $concurrency)', async ({ items, concurrency }) => {
    const expected = Array.from({ length: items }, (_, index) => index);
    const started: number[] = [];
    const results = await runTaskPool({
      items: expected,
      concurrency,
      run: async (value) => {
        started.push(value);
        return value;
      },
    });

    expect([...started].sort((left, right) => left - right)).toEqual(expected);
    expect(results.map(({ value }) => value)).toEqual(expected);
  });

  it('rejects invalid concurrency values', async () => {
    await expect(runTaskPool({ items: [1], concurrency: 0, run: async (value) => value })).rejects.toThrow(
      'positive integer',
    );
  });
});
