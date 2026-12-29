/*
 * Sunrise and sunset using the NOAA algorithm. A TypeScript port of parts of
 * KosherJava, https://github.com/KosherJava/zmanim
 *
 * Copyright (C) 2004-2026 Eliyahu Hershfeld
 *
 * This library is free software; you can redistribute it and/or modify it under
 * the terms of the GNU Lesser General Public License as published by the Free
 * Software Foundation; version 2.1 of the License.
 *
 * This library is distributed in the hope that it will be useful, but WITHOUT
 * ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
 * FOR A PARTICULAR PURPOSE. See the GNU Lesser General Public License for more
 * details.
 */
export {GeoLocation, type HorizonElevation} from './geolocation.js';
export {
  ASTRONOMICAL_ZENITH,
  CIVIL_ZENITH,
  GEOMETRIC_ZENITH,
  NAUTICAL_ZENITH,
  NOAACalculator,
  type NOAACalculatorOptions,
} from './calculator.js';
