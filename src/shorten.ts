/** An address by its ends, the way people compare them. */
export const shorten = (address: string) => `${address.slice(0, 4)}...${address.slice(-4)}`;
