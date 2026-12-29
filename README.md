# @hebcal/noaa
sunrise and sunset via NOAA algorithm with elevation, based on KosherJava

## Introduction
This is a TypeScript port of the `GeoLocation` and `NOAACalculator` classes from
[KosherJava](https://github.com/KosherJava/zmanim). It uses the native JavaScript
`Date` and `Intl`, has no dependencies, and runs in Node.js 24+ and modern browsers.

## Installation
```bash
$ npm install @hebcal/noaa
```

## Synopsis
```javascript
import {GeoLocation, NOAACalculator} from '@hebcal/noaa';

const denver = new GeoLocation('Denver', 39.73915, -104.9847, 1636, 'America/Denver');
const date = new Date(2020, 5, 5); // Friday June 5 2020
const calculator = new NOAACalculator(denver, date);

const sunset = calculator.getSunset(); // a Date, or null if the sun does not set
console.log(sunset.toISOString()); // '2020-06-06T02:32:55.872Z'
console.log(sunset.toLocaleTimeString('en-US', {timeZone: denver.timeZone})); // '8:32:55 PM'
```

## Dates and time zones
* **Input** is a calendar date: the year, month and day that the `Date` has in local
  time. Write `new Date(2020, 5, 5)`, not `new Date('2020-06-05')`. The second form
  means midnight UTC, which is still June 4 in the Americas.
* **Output** is a moment in time. A `Date` carries no time zone, so pass
  `location.timeZone` when you display it.
* The `TZ` environment variable and the browser's own time zone do not affect results.
  The one exception is a date that the local time zone skipped entirely, such as
  December 30, 2011 in Samoa, because no local `Date` can represent it.

## Upgrading from 0.12
* `Temporal` is gone. Pass a `Date` instead of a `Temporal.PlainDate`, and expect
  `Date | null` instead of `Temporal.ZonedDateTime | null`.
* `GeoLocation` cannot be changed after it is created, and has properties instead of
  getters and setters: `latitude`, `longitude`, `elevation`, `name` and `timeZone`.
* Sunrise and sunset move by up to about 4 seconds at most latitudes, and by a minute or
  more on some days in the polar regions. Following KosherJava, they now use the
  sun's apparent radius on the date, and an earth radius of 6371.0088 km. For the old
  sea-level times, pass `{solarRadius: 16 / 60}` as the third argument.
* `getSunTransit()` is now astronomical noon, not the midpoint of sunrise and sunset.
* `getSolarElevation()` and `getSolarAzimuth()` take a `Date` and a `GeoLocation`.
  Azimuth is now a full compass bearing from 0 to 360. Elevation follows the current
  KosherJava formula, and differs from 0.12 by up to about 0.8 degrees.
* The `getUTC...()` methods, `getEpochMillisFromTime()`, `getElevationAdjustment()`,
  `adjustZenith()` and `getTimeOffset()` are gone.

## [API Documentation](https://hebcal.github.io/api/noaa/index.html)
