/** Amounts. The network counts whole units, people count tokens. */

/** One token is ten million units. A unit is the least that can exist. */
const UNITS = 10_000_000n;

/** "12.5" tokens in units. */
export function toUnits(amount: string): bigint {
  const [, whole, part = ''] = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount.trim()) ?? [];
  if (whole === undefined) {
    throw new Error(amount.trim() ? `Not an amount: ${amount}` : 'An amount is missing');
  }
  return BigInt(whole) * UNITS + BigInt(part.padEnd(7, '0'));
}

/** Units as a number of tokens, without needless zeros. */
export function fromUnits(units: bigint): string {
  const part = (units % UNITS).toString().padStart(7, '0').replace(/0+$/, '');
  return `${units / UNITS}${part && `.${part}`}`;
}

/** Units the way people write amounts: 1,000,000.5 */
export function pretty(units: bigint): string {
  const [whole = '0', part] = fromUnits(units).split('.');
  return BigInt(whole).toLocaleString('en') + (part ? `.${part}` : '');
}

/** The same where only the size matters. The part behind the point goes, unless it is all there is. */
export const rough = (units: bigint): string =>
  pretty(units < 100n * UNITS ? units : units - (units % UNITS));

/** A large amount without its small change, for a sentence. But 999,999.9999999 is not 999,999. */
export function rounded(units: bigint): string {
  const change = units % UNITS;
  const isLarge = units > 1000n * UNITS;
  return pretty(isLarge && change < (UNITS * 99n) / 100n ? units - change : units);
}
