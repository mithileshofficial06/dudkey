/** Days and times in words. All of them by the clock of the network, so that everybody reads the same. */

export const dayOf = (time: string) =>
  new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The same for a time of the ledger, which counts seconds. */
export const dayAt = (time: number) => dayOf(new Date(time * 1000).toISOString());

/** With the minute, where a day is not enough. */
export const momentAt = (time: number) =>
  `${dayAt(time)}, ${new Date(time * 1000).toISOString().slice(11, 16)} UTC`;

const PARTS: [name: string, seconds: number][] = [
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
];

/** How long a warranty is, to the second. Nobody may pay for a longer one than they get. */
export function timeInWords(seconds: number): string {
  let left = seconds;
  const words = PARTS.flatMap(([name, length]) => {
    const count = Math.floor(left / length);
    left -= count * length;
    return count === 0 ? [] : `${count} ${name}${count === 1 ? '' : 's'}`;
  });
  return words.join(' ') || 'no time at all';
}
