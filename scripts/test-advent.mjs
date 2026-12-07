import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { rolldown } from 'rolldown';

// lib/advent.ts: the calendar's doors, push-ups for the first week, then power that climbs.
const bundle = await rolldown({ input: 'src/lib/advent.ts' });
let code = (await bundle.generate({ format: 'esm', codeSplitting: false })).output[0].code;
await bundle.close();
code = code.replace(/export\s*\{([^}]*)\};?\s*$/, (_, list) => `return { ${list.split(',').map((s) => s.trim()).filter(Boolean)
  .map((s) => { const [local, name = local] = s.split(/\s+as\s+/); return `${name}: ${local}`; }).join(', ')} };`);
const a = vm.runInNewContext(`(() => {\n${code}\n})()`, { Date, Math, Number, Array, Map });

test('the first week stays push-ups, the rest ask for power that climbs every day', () => {
  const doors = a.adventDoors(new Map(), new Map(), 200, '2026-12-07');
  assert.equal(doors.length, 24);
  assert.deepEqual(doors.slice(0, 7).map((d) => [d.kind, d.target]), [20, 30, 10, 40, 25, 50, 20].map((n) => ['pushups', n]));
  const power = doors.slice(7);
  assert.ok(power.every((d) => d.kind === 'power' && d.target % 10 === 0));
  for (let i = 1; i < power.length; i++) assert.ok(power[i].target > power[i - 1].target);
  assert.equal(power[0].target, 140);
  assert.equal(power.at(-1).target, 300);
  // tiny usual workouts still climb by 10s
  const small = a.powerTargets(10);
  for (let i = 1; i < small.length; i++) assert.ok(small[i] > small[i - 1]);
});

test('a door is done by that day’s push-ups or ⚡, and days are today, missed or ahead', () => {
  const reps = new Map([['2026-12-01', 20], ['2026-12-06', 30]]);
  const power = new Map([['2026-12-08', 150], ['2026-12-09', 40]]);
  const doors = a.adventDoors(reps, power, 200, '2026-12-09');
  assert.equal(doors[0].state, 'done');
  assert.equal(doors[5].state, 'missed');
  assert.equal(doors[5].got, 30);
  assert.equal(doors[7].state, 'done');
  assert.equal(doors[8].state, 'today');
  assert.equal(doors[8].got, 40);
  assert.equal(doors[9].state, 'ahead');
});

test('your usual workout is the median of real ones in the four weeks before 8 December', () => {
  const w = (day, power, pushupsOnly = false) => ({ day, power, pushupsOnly });
  assert.equal(a.usualPower([], 2026), a.DEFAULT_USUAL);
  const list = [w('2026-11-20', 100), w('2026-11-25', 300), w('2026-12-01', 200), w('2026-12-02', 5000, true), w('2026-10-01', 9000), w('2026-12-09', 9000)];
  assert.equal(a.usualPower(list, 2026), 200);
  assert.equal(a.usualPower(list.slice(0, 2), 2026), a.DEFAULT_USUAL);
  assert.equal(a.adventYear('2027-01-03'), 2026);
});
