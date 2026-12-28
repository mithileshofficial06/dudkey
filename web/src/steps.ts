/** What the visitor can do, in seven steps. The words on the slips are all here. */

import type { Stop } from './walk.ts';

export type StepId = 'check-in' | 'buy' | 'break-in' | 'money-back' | 'seal' | 'try-again' | 'look';

export interface Step {
  id: StepId;
  stop: Stop;
  title: string;
  /** Whose place the visitor takes. */
  role: string;
  see: string;
  act: string;
  why: string;
  button: string;
  /** How long the network needs for it. */
  takes: string;
  /** What has to come first. */
  after?: StepId;
  /** The button that leads there. */
  before?: string;
  /** Where the button leads to when it is done. */
  next: string;
}

/** Brackets are around words that `words.ts` explains. */
export const STEPS: Step[] = [
  {
    id: 'check-in',
    stop: 'office',
    title: 'Check in',
    role: 'You are a guest',
    see: 'The front desk. Here you get two [tokens|token] of your own, BYBOOK and SEALED, a million of each.',
    act: 'Ring the bell. They are made for you on the [test network] of [Stellar].',
    why: 'Over the years people hand out [keys|key] to a token and forget them. Whoever has one that works can make more of it. Yours come with five each.',
    button: 'Ring the bell',
    takes: 'up to a minute',
    next: 'To your room, 101',
  },
  {
    id: 'buy',
    stop: '101',
    title: 'Buy some',
    role: 'You play a buyer',
    see: 'Room 101 stands for the token BYBOOK. Its team promises that there will never be more than a million, and 100 [XLM] in the window say so too.',
    act: 'Buy 10,000 BYBOOK for 50 XLM, with a [warranty]. The money is on the house.',
    why: 'If more can be made, yours are worth less. So 40 of your 50 XLM wait in the meter by the door. They come back if the promise breaks.',
    button: 'Pay 50 XLM',
    takes: 'a few seconds',
    after: 'check-in',
    before: 'First check in',
    next: 'Now try to break in',
  },
  {
    id: 'break-in',
    stop: '101',
    title: 'Break in',
    role: 'You play a thief',
    see: 'Five things that people got before the lock. The [master key] is off by now, so none of them should work.',
    act: 'Try them all, or pick one. Each asks the network for more BYBOOK.',
    why: 'Even the [smallest piece|unit] more, 0.0000001, breaks the promise. Whoever makes it takes the 100 XLM, and that is the [pot].',
    button: 'Try them all',
    takes: 'about half a minute',
    after: 'check-in',
    before: 'First check in',
    next: 'Get your money back',
  },
  {
    id: 'money-back',
    stop: '101',
    title: 'Money back',
    role: 'You play the buyer again',
    see: 'The window is empty, so the promise is broken. Your 40 XLM still wait in the meter.',
    act: 'Ask the [contract] for them.',
    why: 'It looks at the pot, sees that somebody took it, and pays. There is no form to fill in and nobody to convince.',
    button: 'Get 40 XLM back',
    takes: 'a few seconds',
    after: 'break-in',
    before: 'First break in',
    next: 'Next door, 102',
  },
  {
    id: 'seal',
    stop: '102',
    title: 'Seal it',
    role: 'You play the team',
    see: 'Room 102 stands for your other token. It is called SEALED, but nobody has sealed it yet: the same five things are out there.',
    act: 'Call the locksmith. Dudkey changes the lock, clears out what is left, puts 100 XLM in the window and melts the last key.',
    why: 'Keys may have been copied. So the lock changes first, and from then on nothing old can come back.',
    button: 'Call the locksmith',
    takes: 'about a minute',
    after: 'check-in',
    before: 'First check in',
    next: 'Try to break in again',
  },
  {
    id: 'try-again',
    stop: '102',
    title: 'Break in again',
    role: 'You play the thief again',
    see: 'The same five things, and a copy of the last key. The 100 XLM lie in the window.',
    act: 'Try them all.',
    why: 'If one works, the money is yours. A test buyer has just bought SEALED with a warranty of one minute, and would get 40 XLM back.',
    button: 'Try them all',
    takes: 'about half a minute',
    after: 'seal',
    before: 'First seal it',
    next: 'Now a real token, 103',
  },
  {
    id: 'look',
    stop: '103',
    title: 'Look at a real one',
    role: 'You are yourself',
    see: 'This room is for any token of the real network. Every way to make more of it will hang here, like a key.',
    act: 'Pick one, or paste its code and [issuer]. We only read, nothing is sent.',
    why: '{locked} tokens there have a locked issuer. {leaking} of them can still grow, {selling} through an old offer like the one in 101.',
    button: 'Look',
    takes: 'up to 20 seconds',
    next: 'Out to the road',
  },
];

/** Whoever has bought nothing in 101 hears what a buyer gets. Nothing in the meter is theirs. */
export const BOUGHT_NONE = {
  'break-in': { next: 'What a buyer gets now' },
  'money-back': {
    see: 'The window is empty, so the promise is broken. You bought none, so nothing in the meter is yours.',
    act: 'Ask the [contract] all the same, and hear what a buyer gets.',
    button: 'Ask the contract',
  },
} satisfies Partial<Record<StepId, Partial<Step>>>;

/** What the button says while a recorded run is shown. Nobody pays anything then. */
export const PLAY = 'Show this step';

export const stepOf = (id: StepId): Step => STEPS.find((step) => step.id === id)!;
export const numberOf = (id: StepId): number => STEPS.findIndex((step) => step.id === id) + 1;
