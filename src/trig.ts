const DEGREES_TO_RADIANS = Math.PI / 180;
const RADIANS_TO_DEGREES = 180 / Math.PI;

export const toRadians = (degrees: number): number =>
  degrees * DEGREES_TO_RADIANS;
export const toDegrees = (radians: number): number =>
  radians * RADIANS_TO_DEGREES;

export const sinDegrees = (degrees: number): number =>
  Math.sin(toRadians(degrees));
export const cosDegrees = (degrees: number): number =>
  Math.cos(toRadians(degrees));
export const tanDegrees = (degrees: number): number =>
  Math.tan(toRadians(degrees));
export const asinDegrees = (ratio: number): number =>
  toDegrees(Math.asin(ratio));
export const acosDegrees = (ratio: number): number =>
  toDegrees(Math.acos(ratio));

/** Remainder that is never negative, unlike the `%` operator */
export const modulo = (value: number, divisor: number): number =>
  ((value % divisor) + divisor) % divisor;
