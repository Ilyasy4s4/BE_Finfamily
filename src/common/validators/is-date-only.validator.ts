import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidIsoDate, MONTH_KEY_RE } from '../utils/date-only.js';

interface ValidatorLike {
  validate(value: unknown): boolean;
}

function makeValidator(
  name: string,
  defaultMessage: string,
  options: ValidationOptions | undefined,
  validate: ValidatorLike['validate'],
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name,
      target: object.constructor,
      propertyName,
      options: { message: defaultMessage, ...options },
      validator: { validate } satisfies ValidatorConstraintInterface,
    });
  };
}

/** Tanggal valid berformat YYYY-MM-DD (termasuk cek jumlah hari di bulan). */
export function IsDateOnly(options?: ValidationOptions) {
  return makeValidator(
    'isDateOnly',
    'Tanggal harus berformat YYYY-MM-DD dan merupakan tanggal yang valid',
    options,
    (value) => typeof value === 'string' && isValidIsoDate(value),
  );
}

/** Bulan valid berformat YYYY-MM. */
export function IsMonthKey(options?: ValidationOptions) {
  return makeValidator(
    'isMonthKey',
    'Bulan harus berformat YYYY-MM',
    options,
    (value) => typeof value === 'string' && MONTH_KEY_RE.test(value),
  );
}
