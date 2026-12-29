import {HOUR_MILLIS, MINUTE_MILLIS, timeZoneOffset} from './timezone.js';
import {toDegrees, toRadians} from './trig.js';

/** Elevations of the horizon where the sun rises and sets. See {@link GeoLocation}. */
export interface HorizonElevation {
  /**
   * Elevation in meters above sea level of the horizon at the point where the
   * sun rises. Default 0.
   */
  sunrise?: number;
  /**
   * Elevation in meters above sea level of the horizon at the point where the
   * sun sets. Default 0.
   */
  sunset?: number;
}

function checkDegrees(label: string, value: number, limit: number): number {
  // Written so that NaN fails too
  if (!(Math.abs(value) <= limit)) {
    throw new RangeError(
      `${label} must be between -${limit} and ${limit}: ${value}`
    );
  }
  return value;
}

function checkElevation(label: string, value: number): number {
  if (!(value >= 0 && value < Infinity)) {
    throw new RangeError(`${label} must be a non-negative number: ${value}`);
  }
  return value;
}

/** WGS-84 ellipsoid */
const MAJOR_SEMI_AXIS = 6378137;
const MINOR_SEMI_AXIS = 6356752.3142;
const FLATTENING = 1 / 298.257223563;

interface Geodesic {
  distance: number;
  initialBearing: number;
  finalBearing: number;
}

/**
 * An immutable location: the latitude, longitude, elevation and time zone
 * needed for astronomical calculations.
 *
 * @example
 * const denver = new GeoLocation('Denver', 39.73915, -104.9847, 1636, 'America/Denver');
 */
export class GeoLocation {
  /** Display name, for example "Lakewood, NJ" */
  readonly name: string | null;
  /** Degrees of latitude from -90 to 90; negative values are south of the equator */
  readonly latitude: number;
  /** Degrees of longitude from -180 to 180; negative values are west of Greenwich */
  readonly longitude: number;
  /** Elevation in meters above sea level, never negative */
  readonly elevation: number;
  /** IANA time zone identifier, for example `America/New_York` */
  readonly timeZone: string;
  /** Elevation in meters above sea level of the horizon where the sun rises */
  readonly horizonElevationAtSunrise: number;
  /** Elevation in meters above sea level of the horizon where the sun sets */
  readonly horizonElevationAtSunset: number;

  /**
   * @param name display name, for example "Lakewood, NJ"
   * @param latitude degrees from -90 to 90; negative values are south of the equator
   * @param longitude degrees from -180 to 180; negative values are west of Greenwich
   * @param elevation meters above sea level. Use 0 for a place below sea
   *  level: terrain that blocks the view of the sun does not delay halachic
   *  sunrise.
   * @param timeZone IANA time zone identifier, for example `America/New_York`.
   *  An unknown zone is reported by the first calculation that needs it, not here.
   * @param horizon elevation of the horizon, where it is not at sea level.
   *  Sunrise and sunset are then calculated from the observer's height above
   *  that horizon.
   * @throws {RangeError} if a coordinate or an elevation is out of range
   */
  constructor(
    name: string | null,
    latitude: number,
    longitude: number,
    elevation: number,
    timeZone: string,
    horizon: HorizonElevation = {}
  ) {
    this.name = name;
    this.latitude = checkDegrees('Latitude', latitude, 90);
    this.longitude = checkDegrees('Longitude', longitude, 180);
    this.elevation = checkElevation('Elevation', elevation);
    this.timeZone = timeZone;
    this.horizonElevationAtSunrise = checkElevation(
      'Horizon elevation at sunrise',
      horizon.sunrise ?? 0
    );
    this.horizonElevationAtSunset = checkElevation(
      'Horizon elevation at sunset',
      horizon.sunset ?? 0
    );
  }

  /**
   * The observer's height in meters above the sunrise horizon. A horizon
   * higher than the observer gives 0, since land that blocks the sun does not
   * delay halachic sunrise.
   */
  get sunriseElevation(): number {
    return Math.max(this.elevation - this.horizonElevationAtSunrise, 0);
  }

  /**
   * The observer's height in meters above the sunset horizon. A horizon
   * higher than the observer gives 0, since land that blocks the sun does not
   * make halachic sunset earlier.
   */
  get sunsetElevation(): number {
    return Math.max(this.elevation - this.horizonElevationAtSunset, 0);
  }

  /**
   * Returns the UTC offset in milliseconds, including any daylight saving
   * time, in effect at this location at a given moment. Positive values are
   * east of Greenwich.
   */
  getTimeZoneOffset(instant: Date): number {
    return timeZoneOffset(this.timeZone, instant.getTime());
  }

  /**
   * Returns how far, in milliseconds, [local mean time](https://en.wikipedia.org/wiki/Local_mean_time)
   * is ahead of the clock at a given moment. Local mean time follows the
   * longitude, at 4 minutes per degree.
   */
  getLocalMeanTimeOffset(instant: Date): number {
    return Math.trunc(
      this.longitude * 4 * MINUTE_MILLIS - this.getTimeZoneOffset(instant)
    );
  }

  /**
   * Returns the number of days to add to a calendar date before calculating
   * solar times for it: -1, 0 or 1.
   *
   * It is 0 except where the time zone is on the other side of the
   * [180th meridian](https://en.wikipedia.org/wiki/180th_meridian) from the
   * location. Samoa, at longitude -172, keeps a UTC+13 clock, so its calendar
   * is a day ahead of what its longitude implies and the result is -1.
   */
  getAntimeridianAdjustment(instant: Date): -1 | 0 | 1 {
    const hours = this.getLocalMeanTimeOffset(instant) / HOUR_MILLIS;
    if (hours >= 20) {
      return 1;
    }
    return hours <= -20 ? -1 : 0;
  }

  /**
   * Returns the [geodesic](https://en.wikipedia.org/wiki/Geodesics_on_an_ellipsoid)
   * distance to another location in meters, using
   * [Vincenty's inverse formula](https://www.ngs.noaa.gov/PUBS_LIB/inverse.pdf).
   * The result is `NaN` if the formula does not converge, which happens for
   * nearly antipodal points.
   */
  getGeodesicDistance(location: GeoLocation): number {
    return this.vincentyInverse(location).distance;
  }

  /**
   * Returns the bearing in degrees at which the geodesic to another location
   * leaves this one. Convergence is as for {@link getGeodesicDistance}.
   */
  getGeodesicInitialBearing(location: GeoLocation): number {
    return this.vincentyInverse(location).initialBearing;
  }

  /**
   * Returns the bearing in degrees at which the geodesic from this location
   * arrives at another. Convergence is as for {@link getGeodesicDistance}.
   */
  getGeodesicFinalBearing(location: GeoLocation): number {
    return this.vincentyInverse(location).finalBearing;
  }

  private vincentyInverse(location: GeoLocation): Geodesic {
    const f = FLATTENING;
    const L = toRadians(location.longitude - this.longitude);
    const U1 = Math.atan((1 - f) * Math.tan(toRadians(this.latitude)));
    const U2 = Math.atan((1 - f) * Math.tan(toRadians(location.latitude)));
    const sinU1 = Math.sin(U1);
    const cosU1 = Math.cos(U1);
    const sinU2 = Math.sin(U2);
    const cosU2 = Math.cos(U2);

    let lambda = L;
    for (let i = 1; i < 20; i++) {
      const sinLambda = Math.sin(lambda);
      const cosLambda = Math.cos(lambda);
      const sinSigma = Math.sqrt(
        (cosU2 * sinLambda) ** 2 +
          (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) ** 2
      );
      if (sinSigma === 0) {
        return {distance: 0, initialBearing: 0, finalBearing: 0}; // same point
      }
      const cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
      const sigma = Math.atan2(sinSigma, cosSigma);
      const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
      const cosSqAlpha = 1 - sinAlpha ** 2;
      // cosSqAlpha is 0 for two points on the equator
      const cos2SigmaM =
        cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;
      const C = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha));
      const previous = lambda;
      lambda =
        L +
        (1 - C) *
          f *
          sinAlpha *
          (sigma +
            C *
              sinSigma *
              (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)));
      if (Math.abs(lambda - previous) > 1e-12) {
        continue;
      }

      const uSq =
        (cosSqAlpha * (MAJOR_SEMI_AXIS ** 2 - MINOR_SEMI_AXIS ** 2)) /
        MINOR_SEMI_AXIS ** 2;
      const A =
        1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
      const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
      const deltaSigma =
        B *
        sinSigma *
        (cos2SigmaM +
          (B / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM ** 2) -
              (B / 6) *
                cos2SigmaM *
                (-3 + 4 * sinSigma ** 2) *
                (-3 + 4 * cos2SigmaM ** 2)));
      return {
        distance: MINOR_SEMI_AXIS * A * (sigma - deltaSigma),
        initialBearing: toDegrees(
          Math.atan2(
            cosU2 * sinLambda,
            cosU1 * sinU2 - sinU1 * cosU2 * cosLambda
          )
        ),
        finalBearing: toDegrees(
          Math.atan2(
            cosU1 * sinLambda,
            -sinU1 * cosU2 + cosU1 * sinU2 * cosLambda
          )
        ),
      };
    }
    return {distance: NaN, initialBearing: NaN, finalBearing: NaN};
  }

  /**
   * Returns the constant bearing in degrees of the
   * [rhumb line](https://en.wikipedia.org/wiki/Rhumb_line) to another location.
   */
  getRhumbLineBearing(location: GeoLocation): number {
    let dLon = toRadians(location.longitude - this.longitude);
    if (Math.abs(dLon) > Math.PI) {
      dLon -= Math.sign(dLon) * 2 * Math.PI; // shorter way, across the antimeridian
    }
    return toDegrees(Math.atan2(dLon, this.mercatorLatitudeDelta(location)));
  }

  /**
   * Returns the length in meters of the
   * [rhumb line](https://en.wikipedia.org/wiki/Rhumb_line) to another location.
   */
  getRhumbLineDistance(location: GeoLocation): number {
    const latitude = toRadians(this.latitude);
    const dLat = toRadians(location.latitude) - latitude;
    let dLon = Math.abs(
      toRadians(location.longitude) - toRadians(this.longitude)
    );
    if (dLon > Math.PI) {
      dLon = 2 * Math.PI - dLon; // shorter way, across the antimeridian
    }
    let q = dLat / this.mercatorLatitudeDelta(location);
    if (!Number.isFinite(q)) {
      q = Math.cos(latitude); // due east or west
    }
    return Math.sqrt(dLat ** 2 + q ** 2 * dLon ** 2) * MAJOR_SEMI_AXIS;
  }

  /** Difference in latitude as stretched by the Mercator projection */
  private mercatorLatitudeDelta(location: GeoLocation): number {
    return Math.log(
      Math.tan(toRadians(location.latitude) / 2 + Math.PI / 4) /
        Math.tan(toRadians(this.latitude) / 2 + Math.PI / 4)
    );
  }
}
