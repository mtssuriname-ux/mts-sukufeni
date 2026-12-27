export const fullNameError = 'Vul je volledige naam in, met minstens twee woorden.';

export function hasFullName(value: string) {
  return value.trim().split(/\s+/u).filter(word => /\p{L}/u.test(word)).length >= 2;
}
