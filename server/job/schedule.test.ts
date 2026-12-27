import schedule from 'node-schedule';
import assert from 'node:assert/strict';
import { it } from 'node:test';

it('keeps recurring after the first invocation and cancels the replacement schedule', (t) => {
  const start = Date.parse('2026-01-15T00:00:00Z');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
  const fires: number[] = [];
  const job = schedule.scheduleJob('0 */5 * * * *', (date) => {
    fires.push(date.getTime() - start);
  });
  t.after(() => {
    job.cancel();
  });

  assert.equal(job.nextInvocation()?.getTime(), start + 300_000);
  t.mock.timers.tick(300_000);
  assert.deepEqual(fires, [300_000]);
  assert.equal(job.nextInvocation()?.getTime(), start + 600_000);
  assert.equal(schedule.rescheduleJob(job, '0 * * * * *'), job);
  t.mock.timers.tick(60_000);
  assert.deepEqual(fires, [300_000, 360_000]);
  assert.equal(job.cancel(), true);
  assert.equal(job.nextInvocation(), null);
  t.mock.timers.tick(600_000);
  assert.deepEqual(fires, [300_000, 360_000]);
});

it('respects Berlin wall time and the inclusive end across the spring clock change', (t) => {
  const start = Date.parse('2026-03-28T01:59:59Z');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
  const fires: string[] = [];
  const job = schedule.scheduleJob(
    {
      rule: '0 0 3 * * *',
      tz: 'Europe/Berlin',
      start: new Date(start),
      end: new Date('2026-03-29T01:00:00Z'),
    },
    (date) => {
      fires.push(date.toISOString());
    }
  );
  t.after(() => {
    job.cancel();
  });

  t.mock.timers.tick(1000);
  assert.equal(
    job.nextInvocation()?.getTime(),
    Date.parse('2026-03-29T01:00:00Z')
  );
  t.mock.timers.tick(23 * 60 * 60 * 1000);
  assert.deepEqual(fires, [
    '2026-03-28T02:00:00.000Z',
    '2026-03-29T01:00:00.000Z',
  ]);
  assert.equal(job.nextInvocation(), null);
});

it('fires a one-time date only once', (t) => {
  const start = Date.parse('2026-01-15T00:00:00Z');
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
  const callback = t.mock.fn();
  const job = schedule.scheduleJob(new Date(start + 1000), callback);
  t.mock.timers.tick(1000);
  assert.equal(job.nextInvocation(), null);
  t.mock.timers.tick(60_000);
  assert.equal(callback.mock.callCount(), 1);
});
