// Compares every calculation with the output of KosherJava itself.
// See KosherJavaFixture.java for how kosherjava.json is made.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GeoLocation, NOAACalculator} from '../dist/index.js';

type Row = [date: string, ...values: (number | null)[]];
interface Fixture {
  location: [string, number, number, number, number, number, string];
  days: Row[];
}

const fixtures: Fixture[] = JSON.parse(
  readFileSync(new URL('./kosherjava.json', import.meta.url), 'utf8')
);

// Governments change clock rules at short notice, and each runtime has its own
// copy of the time zone database. After this date, skip values that depend on it.
const ZONE_RULES_SETTLED = '2026-07-01';

for (const {location, days} of fixtures) {
  const [name, latitude, longitude, elevation, sunrise, sunset, zone] =
    location;
  test(`matches KosherJava: ${name}`, () => {
    const gloc = new GeoLocation(name, latitude, longitude, elevation, zone, {
      sunrise,
      sunset,
    });
    for (const [iso, ...expected] of days) {
      const [y = 0, m = 0, d = 0] = iso.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      if (date.getDate() !== d) {
        // Run with TZ=Pacific/Apia, which skipped December 30, 2011, so no
        // local Date can stand for it
        assert.equal(iso, '2011-12-30');
        continue;
      }
      const calc = new NOAACalculator(gloc, date);
      const instant = new Date(Date.UTC(y, m - 1, d) + 37_000_000);
      const actual: [string, Date | number | null, number][] = [
        ['getStartOfDay', calc.getStartOfDay(), 0],
        ['getEndOfDay', calc.getEndOfDay(), 0],
        ['getSunrise', calc.getSunrise(), 1],
        ['getSeaLevelSunrise', calc.getSeaLevelSunrise(), 1],
        ['getSunset', calc.getSunset(), 1],
        ['getSeaLevelSunset', calc.getSeaLevelSunset(), 1],
        ['16.1 dawn', calc.getSunriseOffsetByDegrees(106.1), 1],
        ['8.5 dusk', calc.getSunsetOffsetByDegrees(98.5), 1],
        ['getSunTransit', calc.getSunTransit(), 1],
        ['getSolarMidnight', calc.getSolarMidnight(), 1],
        ['getTimeAtAzimuth(90)', calc.getTimeAtAzimuth(90), 1],
        ['getTimeAtAzimuth(270)', calc.getTimeAtAzimuth(270), 1],
        ['getLocalMeanTime', calc.getLocalMeanTime(12), 1],
        ['getLocalMeanTimeOffset', gloc.getLocalMeanTimeOffset(instant), 0],
        ['getAntimeridianAdjustment', gloc.getAntimeridianAdjustment(instant), 0],
        ['getSolarElevation', NOAACalculator.getSolarElevation(instant, gloc), 1e-8],
        ['getSolarAzimuth', NOAACalculator.getSolarAzimuth(instant, gloc), 1e-8],
      ];
      assert.equal(actual.length, expected.length);
      actual.forEach(([label, value, tolerance], i) => {
        const usesClock = /OfDay$|^getLocalMeanTimeOffset$/.test(label);
        if (usesClock && iso > ZONE_RULES_SETTLED) {
          return;
        }
        const want = expected[i] ?? null;
        const message = `${iso} ${label}: ${value} vs ${want}`;
        if (value === null || want === null) {
          assert.equal(value, want, message);
        } else {
          assert.ok(Math.abs(Number(value) - want) <= tolerance, message);
        }
      });
    }
  });
}
