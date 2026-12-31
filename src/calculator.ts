import type {GeoLocation} from './geolocation.js';
import {
  solarPosition,
  utcMidnight,
  utcNoon,
  utcTimeAtAzimuth,
  utcTimeAtZenith,
} from './solar.js';
import {apparentSolarRadius} from './solarRadius.js';
import {
  DAY_MILLIS,
  HOUR_MILLIS,
  MINUTE_MILLIS,
  checkTimeZone,
  wallTimeToEpochMillis,
} from './timezone.js';
import {acosDegrees} from './trig.js';

/** Zenith angle of the horizon, 90°, used for sunrise and sunset */
export const GEOMETRIC_ZENITH = 90;
/** Zenith angle of the sun at civil twilight, 96° */
export const CIVIL_ZENITH = 96;
/** Zenith angle of the sun at nautical twilight, 102° */
export const NAUTICAL_ZENITH = 102;
/** Zenith angle of the sun at astronomical twilight, 108° */
export const ASTRONOMICAL_ZENITH = 108;

/** Settings for {@link NOAACalculator}. The defaults match KosherJava. */
export interface NOAACalculatorOptions {
  /**
   * How far the atmosphere raises the sun at the horizon, in degrees.
   * Default 34/60, the usual average of 34 arcminutes.
   */
  refraction?: number;
  /**
   * The sun's radius in degrees, or `'apparent'` (the default) for the radius
   * on the date being calculated, which varies from 0.2622 to 0.2711. Pass
   * `16 / 60` to match software that uses a constant 16 arcminutes.
   */
  solarRadius?: number | 'apparent';
  /**
   * The earth's radius in kilometers, used only to adjust for elevation.
   * Default 6371.0088.
   */
  earthRadius?: number;
}

type SolarEvent = 'sunrise' | 'sunset' | 'noon' | 'midnight';

/** Returns midnight UTC on the calendar date that a `Date` has in local time */
function localDateToDayMillis(date: Date): number {
  // Not Date.UTC(), which reads the years 0-99 as 1900-1999
  return new Date(0).setUTCFullYear(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
}

/**
 * Calculates sunrise, sunset, twilight and related times for one location on
 * one calendar date, using the algorithm of the US National Oceanic and
 * Atmospheric Administration (NOAA).
 *
 * This is a port of `NOAACalculator` from
 * [KosherJava](https://github.com/KosherJava/zmanim), along with the parts of
 * its `AstronomicalCalendar` that turn the results into moments in time.
 *
 * Methods return a `Date`, or `null` when the event does not happen, as with
 * sunrise during an Arctic summer. A `Date` is a moment in time and carries no
 * time zone, so supply the location's zone to display it.
 *
 * @example
 * const denver = new GeoLocation('Denver', 39.73915, -104.9847, 1636, 'America/Denver');
 * const calculator = new NOAACalculator(denver, new Date(2020, 5, 5));
 * const sunset = calculator.getSunset();
 * sunset?.toLocaleTimeString('en-US', {timeZone: denver.timeZone}); // '8:32:55 PM'
 */
export class NOAACalculator {
  /** The location that times are calculated for */
  readonly location: GeoLocation;

  private readonly refraction: number;
  private readonly solarRadius: number | 'apparent';
  private readonly earthRadius: number;
  /** The requested calendar date, as midnight UTC */
  private readonly dayMillis: number;
  /** The date to calculate with; see `GeoLocation.getAntimeridianAdjustment()` */
  private readonly solarDayMillis: number;

  /**
   * @param location the location to calculate times for
   * @param date the calendar date at that location. Only the year, month and
   *  day are used, as given by `getFullYear()`, `getMonth()` and `getDate()`,
   *  so `new Date(2020, 5, 5)` is June 5 whatever the time zone of the process
   *  or browser. Avoid `new Date('2020-06-05')`: it means midnight UTC, which
   *  is still June 4 in the Americas.
   * @param options settings that change how sunrise and sunset are defined
   * @throws {RangeError} if the date is invalid, the location's time zone is
   *  unknown, or an option is out of range
   */
  constructor(
    location: GeoLocation,
    date: Date,
    options: NOAACalculatorOptions = {}
  ) {
    const {
      refraction = 34 / 60,
      solarRadius = 'apparent',
      earthRadius = 6371.0088,
    } = options;
    if (Number.isNaN(date.getTime())) {
      throw new RangeError('Invalid date');
    }
    if (!Number.isFinite(refraction)) {
      throw new RangeError(`Refraction must be a finite number: ${refraction}`);
    }
    if (
      solarRadius !== 'apparent' &&
      !(solarRadius >= 0 && solarRadius < Infinity)
    ) {
      throw new RangeError(
        `Solar radius must be a non-negative number: ${solarRadius}`
      );
    }
    if (!(earthRadius > 0 && earthRadius < Infinity)) {
      throw new RangeError(
        `Earth radius must be a positive number: ${earthRadius}`
      );
    }
    this.location = location;
    this.refraction = refraction;
    this.solarRadius = solarRadius;
    this.earthRadius = earthRadius;
    this.dayMillis = localDateToDayMillis(date);
    checkTimeZone(location.timeZone);
    // Finding the start of the day is slow, so skip it where the adjustment is
    // certain to be 0. UTC offsets run from -12 to +14 hours, so local mean
    // time can be 20 hours from the clock only outside these longitudes.
    const {longitude} = location;
    const adjustment =
      longitude > -90 && longitude < 120
        ? 0
        : location.getAntimeridianAdjustment(this.getStartOfDay());
    this.solarDayMillis = this.dayMillis + adjustment * DAY_MILLIS;
  }

  /**
   * Returns the moment the calendar date begins on the location's clock. If
   * clocks go forward at midnight, this is the first moment after the change.
   */
  getStartOfDay(): Date {
    return this.midnight(this.dayMillis);
  }

  /** Returns the moment the next calendar date begins on the location's clock. */
  getEndOfDay(): Date {
    return this.midnight(this.dayMillis + DAY_MILLIS);
  }

  /** Returns sunrise, adjusted for the location's elevation. */
  getSunrise(): Date | null {
    return this.timeAtZenith(GEOMETRIC_ZENITH, 'sunrise', true);
  }

  /** Returns sunrise as if the location were at sea level. */
  getSeaLevelSunrise(): Date | null {
    return this.timeAtZenith(GEOMETRIC_ZENITH, 'sunrise', false);
  }

  /** Returns sunset, adjusted for the location's elevation. */
  getSunset(): Date | null {
    return this.timeAtZenith(GEOMETRIC_ZENITH, 'sunset', true);
  }

  /** Returns sunset as if the location were at sea level. */
  getSeaLevelSunset(): Date | null {
    return this.timeAtZenith(GEOMETRIC_ZENITH, 'sunset', false);
  }

  /** Returns the start of civil twilight, when the sun is 6° below the horizon. */
  getBeginCivilTwilight(): Date | null {
    return this.getSunriseOffsetByDegrees(CIVIL_ZENITH);
  }

  /** Returns the start of nautical twilight, when the sun is 12° below the horizon. */
  getBeginNauticalTwilight(): Date | null {
    return this.getSunriseOffsetByDegrees(NAUTICAL_ZENITH);
  }

  /** Returns the start of astronomical twilight, when the sun is 18° below the horizon. */
  getBeginAstronomicalTwilight(): Date | null {
    return this.getSunriseOffsetByDegrees(ASTRONOMICAL_ZENITH);
  }

  /** Returns the end of civil twilight, when the sun is 6° below the horizon. */
  getEndCivilTwilight(): Date | null {
    return this.getSunsetOffsetByDegrees(CIVIL_ZENITH);
  }

  /** Returns the end of nautical twilight, when the sun is 12° below the horizon. */
  getEndNauticalTwilight(): Date | null {
    return this.getSunsetOffsetByDegrees(NAUTICAL_ZENITH);
  }

  /** Returns the end of astronomical twilight, when the sun is 18° below the horizon. */
  getEndAstronomicalTwilight(): Date | null {
    return this.getSunsetOffsetByDegrees(ASTRONOMICAL_ZENITH);
  }

  /**
   * Returns the time before solar noon when the center of the sun is at a
   * zenith angle.
   *
   * A zenith of exactly 90 means sunrise, and is adjusted for refraction, the
   * sun's radius and elevation. No other angle is adjusted.
   * @param zenith degrees from the vertical, so 16.1° below the horizon is `90 + 16.1`
   */
  getSunriseOffsetByDegrees(zenith: number): Date | null {
    return this.timeAtZenith(zenith, 'sunrise', true);
  }

  /**
   * Returns the time after solar noon when the center of the sun is at a
   * zenith angle.
   *
   * A zenith of exactly 90 means sunset, and is adjusted for refraction, the
   * sun's radius and elevation. No other angle is adjusted.
   * @param zenith degrees from the vertical, so 8.5° below the horizon is `90 + 8.5`
   */
  getSunsetOffsetByDegrees(zenith: number): Date | null {
    return this.timeAtZenith(zenith, 'sunset', true);
  }

  /**
   * Returns astronomical solar noon, when the sun crosses the meridian. It
   * exists on every date, even where the sun does not rise.
   *
   * This can differ by some seconds from the midpoint of sunrise and sunset.
   */
  getSunTransit(): Date {
    const hours = utcNoon(this.solarDayMillis, this.location.longitude);
    return this.toDate(hours, 'noon');
  }

  /**
   * Returns astronomical solar midnight at the end of the date, about 12 hours
   * after {@link getSunTransit}. It may fall after midnight on the clock.
   */
  getSolarMidnight(): Date {
    const hours = utcMidnight(this.solarDayMillis, this.location.longitude);
    return this.toDate(hours, 'midnight');
  }

  /**
   * Returns when the sun is due east (90) or due west (270), or `null` if that
   * does not happen on the date, as on some dates in the tropics.
   * @throws {RangeError} for any other azimuth
   */
  getTimeAtAzimuth(azimuth: 90 | 270): Date | null {
    if (azimuth !== 90 && azimuth !== 270) {
      throw new RangeError(`Azimuth must be 90 or 270: ${azimuth}`);
    }
    const hours = utcTimeAtAzimuth(this.solarDayMillis, this.location, azimuth);
    return Number.isNaN(hours)
      ? null
      : this.toDate(hours, azimuth === 90 ? 'sunrise' : 'sunset');
  }

  /**
   * Returns the length in milliseconds of a temporal hour (_sha'ah zmanis_),
   * one twelfth of the day, or `null` if either end of the day is `null`. The
   * result is usually not a whole number.
   * @param startOfDay default {@link getSeaLevelSunrise}
   * @param endOfDay default {@link getSeaLevelSunset}
   */
  getTemporalHour(
    startOfDay: Date | null = this.getSeaLevelSunrise(),
    endOfDay: Date | null = this.getSeaLevelSunset()
  ): number | null {
    return startOfDay && endOfDay
      ? (endOfDay.getTime() - startOfDay.getTime()) / 12
      : null;
  }

  /**
   * Returns the moment when local mean time, which follows the longitude
   * rather than a time zone, reaches an hour of the date.
   * @param hours hours after midnight, such as 12 for noon or 13.5 for 1:30 PM
   */
  getLocalMeanTime(hours: number): Date {
    const longitudeMillis = this.location.longitude * 4 * MINUTE_MILLIS;
    return new Date(
      Math.floor(this.solarDayMillis + hours * HOUR_MILLIS - longitudeMillis)
    );
  }

  /**
   * Returns the sun's elevation above the horizon in degrees at a moment,
   * including refraction. It is negative when the sun is below the horizon.
   * The location's own elevation is not considered.
   */
  static getSolarElevation(instant: Date, location: GeoLocation): number {
    return solarPosition(instant.getTime(), location).elevation;
  }

  /**
   * Returns the sun's compass bearing in degrees at a moment, from 0 up to
   * 360: 90 is east and 180 is south.
   */
  static getSolarAzimuth(instant: Date, location: GeoLocation): number {
    return solarPosition(instant.getTime(), location).azimuth;
  }

  private midnight(dayMillis: number): Date {
    return new Date(wallTimeToEpochMillis(this.location.timeZone, dayMillis));
  }

  private timeAtZenith(
    zenith: number,
    event: 'sunrise' | 'sunset',
    useElevation: boolean
  ): Date | null {
    const hours = utcTimeAtZenith(
      this.solarDayMillis,
      this.location,
      zenith === GEOMETRIC_ZENITH
        ? zenith + this.horizonDip(event, useElevation)
        : zenith,
      event
    );
    return Number.isNaN(hours) ? null : this.toDate(hours, event);
  }

  /**
   * Degrees that the center of the sun is below the horizon when its upper
   * edge appears or disappears
   */
  private horizonDip(
    event: 'sunrise' | 'sunset',
    useElevation: boolean
  ): number {
    const {sunriseElevation, sunsetElevation} = this.location;
    const meters = event === 'sunrise' ? sunriseElevation : sunsetElevation;
    const solarRadius =
      this.solarRadius === 'apparent'
        ? apparentSolarRadius(this.solarDayMillis)
        : this.solarRadius;
    // From a height, the horizon is lower than it is from sea level
    const elevationDip = useElevation
      ? acosDegrees(this.earthRadius / (this.earthRadius + meters / 1000))
      : 0;
    return solarRadius + this.refraction + elevationDip;
  }

  /**
   * Converts an hour UTC to a moment, by working out which UTC day it is on.
   *
   * The algorithm gives only a time of day. Adding the longitude turns it into
   * local mean time, which can come out below 0 or above 24. Each kind of
   * event has a 24-hour range of local mean time that belongs to the date, and
   * a result outside that range is on the day before or after.
   */
  private toDate(utcHours: number, event: SolarEvent): Date {
    const localHours = this.location.longitude / 15 + utcHours;
    let days = 0;
    switch (event) {
      case 'sunrise': // from 18:00 on the evening before
        days = localHours > 18 ? -1 : localHours <= -6 ? 1 : 0;
        break;
      case 'sunset': // until 6:00 on the morning after
        days = localHours < 6 ? 1 : localHours >= 30 ? -1 : 0;
        break;
      case 'noon':
        days = localHours < 0 ? 1 : localHours > 24 ? -1 : 0;
        break;
      case 'midnight': // the midnight after the date's noon
        days = localHours < 12 ? 1 : 0;
        break;
    }
    return new Date(
      this.solarDayMillis +
        days * DAY_MILLIS +
        Math.floor(utcHours * HOUR_MILLIS)
    );
  }
}
