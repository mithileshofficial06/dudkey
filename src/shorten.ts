/** An address by its ends, the way people compare them. */
export const shorten = (address: string) => `${address.slice(0, 4)}...${address.slice(-4)}`;

/** Words that start a sentence now. */
export const capital = (words: string) => `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`;
