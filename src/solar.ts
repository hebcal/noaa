/*
 * The NOAA solar position algorithm, from equations in Astronomical Algorithms
 * by Jean Meeus. Pure functions of numbers: nothing here knows about time
 * zones or Date objects.
 *
 * A calendar date is passed as `dayMillis`, the epoch milliseconds of midnight
 * UTC on that date. Times of day are returned as hours UTC in [0, 24).
 */
import {DAY_MILLIS} from './timezone.js';
import {
  acosDegrees,
  asinDegrees,
  cosDegrees,
  modulo,
  sinDegrees,
  tanDegrees,
  toDegrees,
} from './trig.js';

/** Julian day of the Unix epoch */
const JULIAN_DAY_1970 = 2440587.5;
/** Julian day of [J2000.0](https://en.wikipedia.org/wiki/Epoch_(astronomy)#J2000) */
const JULIAN_DAY_2000 = 2451545;
const JULIAN_DAYS_PER_CENTURY = 36525;
const MINUTES_PER_DAY = 1440;

/** Observer's position in degrees; longitude is positive east of Greenwich */
export interface Coordinates {
  readonly latitude: number;
  readonly longitude: number;
}

function julianDay(epochMillis: number): number {
  return epochMillis / DAY_MILLIS + JULIAN_DAY_1970;
}

/** Julian centuries since J2000.0, the time scale of the functions below */
function julianCenturies(julianDay: number): number {
  return (julianDay - JULIAN_DAY_2000) / JULIAN_DAYS_PER_CENTURY;
}

/** Geometric [mean longitude](https://en.wikipedia.org/wiki/Mean_longitude) of the sun in degrees */
function meanLongitude(jc: number): number {
  return modulo(280.46646 + jc * (36000.76983 + 0.0003032 * jc), 360);
}

/** Geometric [mean anomaly](https://en.wikipedia.org/wiki/Mean_anomaly) of the sun in degrees */
function meanAnomaly(jc: number): number {
  return 357.52911 + jc * (35999.05029 - 0.0001537 * jc);
}

/** [Eccentricity](https://en.wikipedia.org/wiki/Orbital_eccentricity) of the earth's orbit */
function orbitEccentricity(jc: number): number {
  return 0.016708634 - jc * (0.000042037 + 0.0000001267 * jc);
}

/** [Equation of the center](https://en.wikipedia.org/wiki/Equation_of_the_center) of the sun in degrees */
function equationOfCenter(jc: number): number {
  const m = meanAnomaly(jc);
  return (
    sinDegrees(m) * (1.914602 - jc * (0.004817 + 0.000014 * jc)) +
    sinDegrees(m + m) * (0.019993 - 0.000101 * jc) +
    sinDegrees(m + m + m) * 0.000289
  );
}

/** Longitude in degrees of the moon's ascending node, which drives nutation */
function lunarNode(jc: number): number {
  return 125.04 - 1934.136 * jc;
}

/** [Apparent longitude](https://en.wikipedia.org/wiki/Apparent_longitude) of the sun in degrees */
function apparentLongitude(jc: number): number {
  const trueLongitude = meanLongitude(jc) + equationOfCenter(jc);
  return trueLongitude - 0.00569 - 0.00478 * sinDegrees(lunarNode(jc));
}

/** Tilt of the earth's axis in degrees, corrected for nutation */
function obliquity(jc: number): number {
  const seconds = 21.448 - jc * (46.815 + jc * (0.00059 - jc * 0.001813));
  const mean = 23 + (26 + seconds / 60) / 60;
  return mean + 0.00256 * cosDegrees(lunarNode(jc));
}

/** [Declination](https://en.wikipedia.org/wiki/Declination) of the sun in degrees */
function declination(jc: number): number {
  return asinDegrees(
    sinDegrees(obliquity(jc)) * sinDegrees(apparentLongitude(jc))
  );
}

/**
 * [Equation of time](https://en.wikipedia.org/wiki/Equation_of_time) in
 * minutes: how far true solar time is ahead of mean solar time
 */
function equationOfTime(jc: number): number {
  const l0 = meanLongitude(jc);
  const e = orbitEccentricity(jc);
  const m = meanAnomaly(jc);
  const y = tanDegrees(obliquity(jc) / 2) ** 2;
  const sinM = sinDegrees(m);
  const radians =
    y * sinDegrees(2 * l0) -
    2 * e * sinM +
    4 * e * y * sinM * cosDegrees(2 * l0) -
    0.5 * y * y * sinDegrees(4 * l0) -
    1.25 * e * e * sinDegrees(2 * m);
  return toDegrees(radians) * 4;
}

/**
 * [Hour angle](https://en.wikipedia.org/wiki/Hour_angle) in degrees between
 * solar noon and the moment the sun is at a zenith angle, or `NaN` if the sun
 * never reaches it
 */
function hourAngle(latitude: number, decl: number, zenith: number): number {
  return acosDegrees(
    cosDegrees(zenith) / (cosDegrees(latitude) * cosDegrees(decl)) -
      tanDegrees(latitude) * tanDegrees(decl)
  );
}

/**
 * Minutes UTC, not reduced to a single day, of the solar noon of a date or of
 * the solar midnight that follows it
 */
function transitMinutes(
  jd: number,
  longitude: number,
  event: 'noon' | 'midnight'
): number {
  const meanTransit = event === 'noon' ? 720 : 1440;
  // The first pass leaves out meanTransit, as KosherJava does. Two more passes
  // remove any effect that has.
  let minutes =
    -longitude * 4 - equationOfTime(julianCenturies(jd - longitude / 360));
  for (let i = 0; i < 2; i++) {
    const jc = julianCenturies(jd + minutes / MINUTES_PER_DAY);
    minutes = meanTransit - longitude * 4 - equationOfTime(jc);
  }
  return minutes;
}

const minutesToHourOfDay = (minutes: number): number =>
  modulo(minutes / 60, 24);

/** Hour UTC of solar noon on a date */
export function utcNoon(dayMillis: number, longitude: number): number {
  return minutesToHourOfDay(
    transitMinutes(julianDay(dayMillis), longitude, 'noon')
  );
}

/** Hour UTC of the solar midnight at the end of a date */
export function utcMidnight(dayMillis: number, longitude: number): number {
  return minutesToHourOfDay(
    transitMinutes(julianDay(dayMillis), longitude, 'midnight')
  );
}

/**
 * Hour UTC when the center of the sun is at a zenith angle, before or after
 * solar noon, or `NaN` if that does not happen on the date
 * @param zenith degrees from the vertical, with any refraction, solar radius
 *  and elevation already included
 */
export function utcTimeAtZenith(
  dayMillis: number,
  {latitude, longitude}: Coordinates,
  zenith: number,
  event: 'sunrise' | 'sunset'
): number {
  const jd = julianDay(dayMillis);
  const direction = event === 'sunrise' ? -1 : 1;

  // The time of the event, using the sun's position at another time of day
  const estimate = (positionMinutes: number): number => {
    const jc = julianCenturies(jd + positionMinutes / MINUTES_PER_DAY);
    const angle = hourAngle(latitude, declination(jc), zenith);
    return 720 + 4 * (direction * angle - longitude) - equationOfTime(jc);
  };

  const noon = transitMinutes(jd, longitude, 'noon');
  let minutes = estimate(noon);
  if (Number.isNaN(minutes)) {
    // The sun's declination at noon puts the zenith out of reach. But it
    // changes by up to about 0.2 degrees in 12 hours, so the sun may still
    // just get there around midnight, when it is lowest.
    minutes = estimate(noon + direction * 720);
  }
  return minutesToHourOfDay(estimate(minutes));
}

/**
 * Hour UTC when the sun is due east or due west, or `NaN` if that does not
 * happen on the date
 */
export function utcTimeAtAzimuth(
  dayMillis: number,
  {latitude, longitude}: Coordinates,
  azimuth: 90 | 270
): number {
  const jd = julianDay(dayMillis);
  const direction = azimuth === 90 ? -1 : 1;
  const meanNoon = 0.5 - longitude / 360;
  let days = meanNoon + (azimuth === 90 ? 0.25 : 0.75);
  for (let i = 0; i < 3; i++) {
    const jc = julianCenturies(jd + days);
    // Out of range, so NaN, in the tropics when the sun stays on one side
    const angle = acosDegrees(
      tanDegrees(declination(jc)) / tanDegrees(latitude)
    );
    days =
      meanNoon +
      (direction * angle) / 360 -
      equationOfTime(jc) / MINUTES_PER_DAY;
  }
  return modulo(days * 24, 24);
}

/** Degrees by which the atmosphere raises the sun's apparent elevation */
function refractionAt(elevation: number): number {
  if (elevation > 85) {
    return 0;
  }
  const tan = tanDegrees(elevation);
  let seconds: number;
  if (elevation > 5) {
    seconds = 58.1 / tan - 0.07 / tan ** 3 + 0.000086 / tan ** 5;
  } else if (elevation > -0.575) {
    seconds =
      1735 +
      elevation *
        (-518.2 +
          elevation * (103.4 + elevation * (-12.79 + 0.711 * elevation)));
  } else {
    seconds = -20.774 / tan;
  }
  return seconds / 3600;
}

const clampRatio = (ratio: number): number => Math.max(-1, Math.min(1, ratio));

/** The sun's position in the sky, in degrees, seen from sea level */
export function solarPosition(
  epochMillis: number,
  {latitude, longitude}: Coordinates
): {elevation: number; azimuth: number} {
  const fractionOfDay = modulo(epochMillis, DAY_MILLIS) / DAY_MILLIS;
  const jc = julianCenturies(julianDay(epochMillis));
  const decl = declination(jc);
  const solarTime = modulo(
    fractionOfDay + equationOfTime(jc) / MINUTES_PER_DAY + longitude / 360,
    1
  );
  // Negative before solar noon, positive after it
  const angle = solarTime * 360 - 180;

  const zenith = acosDegrees(
    clampRatio(
      sinDegrees(latitude) * sinDegrees(decl) +
        cosDegrees(latitude) * cosDegrees(decl) * cosDegrees(angle)
    )
  );
  const elevation = 90 - zenith;

  let azimuth: number;
  const denominator = cosDegrees(latitude) * sinDegrees(zenith);
  if (Math.abs(denominator) > 0.001) {
    const fromSouth = acosDegrees(
      clampRatio(
        (sinDegrees(latitude) * cosDegrees(zenith) - sinDegrees(decl)) /
          denominator
      )
    );
    azimuth = modulo(180 + (angle > 0 ? fromSouth : -fromSouth), 360);
  } else {
    // At a pole, or with the sun straight up or down
    azimuth = latitude > 0 ? 180 : 0;
  }
  return {elevation: elevation + refractionAt(elevation), azimuth};
}
