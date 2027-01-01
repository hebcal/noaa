import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GeoLocation, NOAACalculator} from '../dist/index.js';
import type {NOAACalculatorOptions} from '../dist/index.js';

const denver = new GeoLocation('Denver', 39.73915, -104.9847, 1636, 'America/Denver');
const norway = new GeoLocation(null, 70.1498248, 9.1456867, 0, 'UTC');

const iso = (date: Date | null) => date && date.toISOString();
const denverCalculator = (options?: NOAACalculatorOptions) =>
  new NOAACalculator(denver, new Date(2020, 5, 5), options);

test('sunrise and sunset, with and without elevation', () => {
  const calc = denverCalculator();
  const sunrise = calc.getSunrise();
  const seaLevelSunrise = calc.getSeaLevelSunrise();
  const seaLevelSunset = calc.getSeaLevelSunset();
  const sunset = calc.getSunset();
  assert.ok(sunrise && seaLevelSunrise && seaLevelSunset && sunset);
  assert.ok(sunrise < seaLevelSunrise);
  assert.ok(seaLevelSunrise < seaLevelSunset);
  assert.ok(seaLevelSunset < sunset);
});

test('degree-based times are unchanged from @hebcal/noaa 0.12', () => {
  const calc = denverCalculator();
  assert.equal(iso(calc.getSunriseOffsetByDegrees(90 + 16.1)), '2020-06-05T09:48:37.581Z');
  assert.equal(iso(calc.getSunriseOffsetByDegrees(90 + 11.5)), '2020-06-05T10:23:08.923Z');
  assert.equal(iso(calc.getSunriseOffsetByDegrees(90 + 10.2)), '2020-06-05T10:32:14.456Z');
  assert.equal(iso(calc.getSunsetOffsetByDegrees(90 + 7.083)), '2020-06-06T03:04:21.276Z');
  assert.equal(iso(calc.getSunsetOffsetByDegrees(90 + 8.5)), '2020-06-06T03:13:45.311Z');
});

test('a fixed solar radius gives the sea-level times of @hebcal/noaa 0.12', () => {
  const calc = denverCalculator({solarRadius: 16 / 60});
  assert.equal(iso(calc.getSeaLevelSunrise()), '2020-06-05T11:32:26.007Z');
  assert.equal(iso(calc.getSeaLevelSunset()), '2020-06-06T02:25:01.588Z');
});

test('twilights are the matching degree-based times', () => {
  const calc = denverCalculator();
  const same = (a: Date | null, b: Date | null) => {
    assert.ok(a);
    assert.deepEqual(a, b);
  };
  same(calc.getBeginCivilTwilight(), calc.getSunriseOffsetByDegrees(96));
  same(calc.getBeginNauticalTwilight(), calc.getSunriseOffsetByDegrees(102));
  same(calc.getBeginAstronomicalTwilight(), calc.getSunriseOffsetByDegrees(108));
  same(calc.getEndCivilTwilight(), calc.getSunsetOffsetByDegrees(96));
  same(calc.getEndNauticalTwilight(), calc.getSunsetOffsetByDegrees(102));
  same(calc.getEndAstronomicalTwilight(), calc.getSunsetOffsetByDegrees(108));
});

test('the years 1 to 99 are not read as 1901 to 1999', () => {
  // Degree-based times from @hebcal/noaa 0.12
  for (const [year, dawn] of [
    [70, '0070-06-05T09:43:30.999Z'],
    [99, '0099-06-05T09:43:39.183Z'],
  ] as const) {
    const date = new Date(2000, 5, 5);
    date.setFullYear(year);
    const calc = new NOAACalculator(denver, date);
    assert.equal(iso(calc.getSunriseOffsetByDegrees(90 + 16.1)), dawn);
    assert.equal(calc.getStartOfDay().getUTCFullYear(), year);
    assert.equal(calc.getSunrise()?.getUTCFullYear(), year);
  }
});

test('dates at the edges of the years 0 to 99 have a sunrise', () => {
  // Near the date line, the solar day can be in the year before or after
  const places = [
    new GeoLocation('Apia', -13.8333, -171.7667, 0, 'Pacific/Apia'),
    new GeoLocation('Honolulu', 21.3069, -157.8583, 0, 'Pacific/Honolulu'),
    denver,
  ];
  for (const place of places) {
    for (const [year, month, day] of [
      [-1, 11, 31],
      [0, 0, 1],
      [0, 11, 31],
      [99, 11, 31],
      [100, 0, 1],
    ] as const) {
      const date = new Date(2000, 0, 1);
      date.setFullYear(year, month, day);
      const sunrise = new NOAACalculator(place, date).getSunrise();
      assert.ok(sunrise, `${place.name} ${year}-${month + 1}-${day}`);
      assert.ok(Math.abs(sunrise.getTime() - date.getTime()) < 3 * 86_400_000);
    }
  }
});

test('events that do not happen are null', () => {
  const calc = new NOAACalculator(norway, new Date(2017, 5, 21));
  assert.equal(calc.getSunrise(), null);
  assert.equal(calc.getSunset(), null);
  assert.equal(calc.getTemporalHour(), null);
  assert.ok(calc.getSunTransit());
  assert.ok(calc.getSolarMidnight());
});

test('the sun that only just reaches a zenith is found', () => {
  // From KosherJava's NOAACalculatorTest.getUTCSunRiseSetWhenOnlyJustReached
  const london = new GeoLocation('London', 51.5074, -0.1278, 0, 'UTC');
  const dawn = new NOAACalculator(london, new Date(2024, 5, 3)).getSunriseOffsetByDegrees(106.1);
  const dusk = new NOAACalculator(london, new Date(2024, 6, 20)).getSunsetOffsetByDegrees(108);
  assert.equal(iso(dawn), '2024-06-03T00:10:18.608Z');
  assert.equal(iso(dusk), '2024-07-20T23:51:33.636Z');
});

test('events near the date line fall on the right day', () => {
  // From KosherJava's AstronomicalCalendarTest, one per rule in toDate()
  type Event = 'getSeaLevelSunrise' | 'getSeaLevelSunset' | 'getSunTransit' | 'getSolarMidnight';
  const cases: [Event, number, number, string, number, number, number, number][] = [
    ['getSeaLevelSunrise', -70, 35.235, 'Etc/GMT-2', 2021, 1, 25, 1611527037358],
    ['getSeaLevelSunset', -70, -179.37, 'Etc/GMT+12', 2021, 1, 23, 1611488915349],
    ['getSeaLevelSunset', 68.88, 179, 'Etc/GMT-12', 2021, 12, 2, 1638403159563],
    ['getSolarMidnight', -70, -179.37, 'Etc/GMT+12', 2021, 1, 1, 1609588897446],
    ['getSunTransit', -70, -179.37, 'Etc/GMT+12', 2021, 1, 1, 1609545683526],
    ['getSunTransit', -70, 179, 'Etc/GMT-12', 2021, 9, 14, 1631577581205],
  ];
  for (const [event, latitude, longitude, zone, y, m, d, expected] of cases) {
    const gloc = new GeoLocation(null, latitude, longitude, 0, zone);
    const actual = new NOAACalculator(gloc, new Date(y, m - 1, d))[event]();
    assert.ok(actual && Math.abs(actual.getTime() - expected) < 1000, `${event} ${iso(actual)}`);
  }
});

test('temporal hour', () => {
  const calc = denverCalculator();
  const [sunrise, sunset] = [calc.getSunrise(), calc.getSunset()];
  assert.ok(sunrise && sunset);
  assert.equal(calc.getTemporalHour(sunrise, sunset), (+sunset - +sunrise) / 12);
  assert.ok(calc.getTemporalHour()! < calc.getTemporalHour(sunrise, sunset)!);
  assert.equal(calc.getTemporalHour(null, sunset), null);
});

test('start and end of day follow daylight saving time', () => {
  const day = (zone: string, y: number, m: number, d: number) => {
    const calc = new NOAACalculator(new GeoLocation(null, 0, 0, 0, zone), new Date(y, m - 1, d));
    return [iso(calc.getStartOfDay()), iso(calc.getEndOfDay())];
  };
  // 23 and 25 hours
  assert.deepEqual(day('America/New_York', 2026, 3, 8), ['2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z']);
  assert.deepEqual(day('America/New_York', 2026, 11, 1), ['2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z']);
  // Havana changes its clocks at midnight, so the day starts at 1:00
  assert.deepEqual(day('America/Havana', 2026, 3, 8), ['2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z']);
});

test('the time of day of the date argument is ignored', () => {
  const morning = new NOAACalculator(denver, new Date(2020, 5, 5, 0, 0));
  const night = new NOAACalculator(denver, new Date(2020, 5, 5, 23, 59, 59));
  assert.deepEqual(morning.getSunrise(), night.getSunrise());
});

test('returned dates are independent of the calculator', () => {
  const calc = denverCalculator();
  const before = iso(calc.getStartOfDay());
  calc.getStartOfDay().setTime(0);
  assert.equal(iso(calc.getStartOfDay()), before);
});

test('settings change sunrise but not degree-based times', () => {
  const standard = denverCalculator();
  for (const options of [{refraction: 0.5}, {solarRadius: 0}, {earthRadius: 6356.9}]) {
    const changed = denverCalculator(options);
    assert.notDeepEqual(changed.getSunrise(), standard.getSunrise());
    assert.deepEqual(changed.getBeginCivilTwilight(), standard.getBeginCivilTwilight());
  }
});

test('invalid arguments are rejected', () => {
  assert.throws(() => new NOAACalculator(denver, new Date(NaN)), RangeError);
  assert.throws(() => denverCalculator({solarRadius: -1}), RangeError);
  assert.throws(() => denverCalculator({solarRadius: NaN}), RangeError);
  assert.throws(() => denverCalculator({refraction: NaN}), RangeError);
  assert.throws(() => denverCalculator({earthRadius: 0}), RangeError);
  // @ts-expect-error only 90 and 270 are allowed
  assert.throws(() => denverCalculator().getTimeAtAzimuth(123), RangeError);
  const nowhere = new GeoLocation(null, 0, 0, 0, 'Not/A_Zone');
  assert.throws(() => new NOAACalculator(nowhere, new Date(2020, 5, 5)), RangeError);
});

test('the antimeridian adjustment is 0 wherever the calculator skips it', () => {
  // The extremes of UTC offsets, at the edges of the longitudes that are skipped
  const noon = new Date('2020-06-05T12:00:00Z');
  for (const longitude of [-89.999, 0, 119.999]) {
    for (const zone of ['Etc/GMT+12', 'Etc/GMT-14']) {
      const gloc = new GeoLocation(null, 0, longitude, 0, zone);
      assert.equal(gloc.getAntimeridianAdjustment(noon), 0);
    }
  }
});
