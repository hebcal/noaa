// Expected values are from KosherJava's GeoLocationTest unless noted
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GeoLocation} from '../dist/index.js';

const at = (latitude: number, longitude: number, zone = 'UTC') =>
  new GeoLocation(null, latitude, longitude, 0, zone);
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);

test('properties', () => {
  const gloc = new GeoLocation('Lakewood, NJ', 40.0828, -74.2094, 20, 'America/New_York', {sunrise: 5, sunset: 30});
  assert.deepEqual({...gloc}, {
    name: 'Lakewood, NJ',
    latitude: 40.0828,
    longitude: -74.2094,
    elevation: 20,
    timeZone: 'America/New_York',
    horizonElevationAtSunrise: 5,
    horizonElevationAtSunset: 30,
  });
  assert.equal(gloc.sunriseElevation, 15);
  assert.equal(gloc.sunsetElevation, 0);
});

test('out-of-range values are rejected', () => {
  for (const bad of [90.1, -90.1, NaN]) {
    assert.throws(() => at(bad, 0), RangeError);
  }
  for (const bad of [180.1, -180.1, NaN]) {
    assert.throws(() => at(0, bad), RangeError);
  }
  for (const bad of [-1, NaN, Infinity]) {
    assert.throws(() => new GeoLocation(null, 0, 0, bad, 'UTC'), RangeError);
    assert.throws(() => new GeoLocation(null, 0, 0, 0, 'UTC', {sunrise: bad}), RangeError);
    assert.throws(() => new GeoLocation(null, 0, 0, 0, 'UTC', {sunset: bad}), RangeError);
  }
});

test('time zone offset', () => {
  const offset = (zone: string, iso: string) => at(0, 0, zone).getTimeZoneOffset(new Date(iso)) / 60_000;
  assert.equal(offset('UTC', '2020-01-01T00:00Z'), 0);
  assert.equal(offset('America/New_York', '2020-01-01T00:00Z'), -300);
  assert.equal(offset('America/New_York', '2020-07-01T00:00Z'), -240);
  assert.equal(offset('Asia/Kathmandu', '2020-01-01T00:00Z'), 345);
  // local mean time, before standard time: -4:56:02
  assert.equal(offset('America/New_York', '1880-01-01T00:00Z'), -(4 * 60 + 56 + 2 / 60));
  assert.throws(() => offset('UTC', 'nonsense'), RangeError);
});

test('local mean time offset', () => {
  const newYear = new Date('2017-01-01T00:00:00Z');
  assert.equal(at(51.4772, 0).getLocalMeanTimeOffset(newYear), 0);
  assert.equal(at(40.0828, -74.2094, 'America/New_York').getLocalMeanTimeOffset(newYear), 189744);
});

test('antimeridian adjustment', () => {
  const newYear = new Date('2017-01-01T00:00:00Z');
  const adjustment = (lat: number, lon: number, zone: string) => at(lat, lon, zone).getAntimeridianAdjustment(newYear);
  assert.equal(adjustment(-13.8599098, -171.8031745, 'Pacific/Apia'), -1);
  assert.equal(adjustment(-13.8599098, 179, 'Etc/GMT+12'), 1);
  assert.equal(adjustment(40.71427, -74.00597, 'America/New_York'), 0);
  assert.equal(adjustment(21.30694, -157.85833, 'Pacific/Honolulu'), 0);
  assert.equal(adjustment(-36.84853, 174.76349, 'Pacific/Auckland'), 0);
  assert.equal(adjustment(64.75, 177.48, 'Asia/Anadyr'), 0);
});

test('geodesic distance and bearing', () => {
  const a = at(50.06632222222222, -5.71475);
  const b = at(58.64402222222222, -3.0700944444444445);
  near(a.getGeodesicInitialBearing(b), 9.14186191, 1e-8);
  near(a.getGeodesicFinalBearing(b), 11.29720127, 1e-8);
  near(a.getGeodesicDistance(b), 969954.11445043, 1e-5);
  assert.equal(a.getGeodesicDistance(a), 0);
  // One degree along the equator, by definition of the ellipsoid
  near(at(0, 0).getGeodesicDistance(at(0, 1)), (6378137 * Math.PI) / 180, 1e-3);
  // Nearly antipodal: the formula does not converge
  assert.ok(Number.isNaN(at(0, 0).getGeodesicDistance(at(0.5, 179.7))));
});

test('rhumb line distance and bearing', () => {
  const a = at(50.06638888888889, -5.714722222222222);
  const b = at(58.64388888888889, -3.07);
  near(a.getRhumbLineBearing(b), 10.14069288, 1e-8);
  near(a.getRhumbLineDistance(b), 969995.8368008, 1e-5);
  // Due east, taking the short way across the antimeridian
  near(at(10, 179).getRhumbLineBearing(at(10, -179)), 90, 1e-9);
  near(
    at(10, 179).getRhumbLineDistance(at(10, -179)),
    ((6378137 * Math.PI) / 90) * Math.cos((10 * Math.PI) / 180),
    1e-3
  );
});
