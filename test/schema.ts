/**
 * Whether a list of tokens keeps to the official schema of SEP-42, which is in test/recorded. This
 * knows only the few words that this schema uses, and stops at any other.
 */

import schema from './recorded/sep-0042.schema.json' with { type: 'json' };

type Rule = Record<string, unknown>;

const TOLD = new Set(['$schema', 'title', 'description', 'definitions']);
const definitions = schema.definitions as Record<string, Rule>;

/** What is wrong with it, in short words. Nothing, if any wallet can read it. */
export const faultsOf = (value: unknown): string[] => check(value, schema as Rule, 'list');

function check(value: unknown, rule: Rule, where: string): string[] {
  const text = typeof value === 'string' ? value : undefined;
  const items = Array.isArray(value) ? value : undefined;
  const number = typeof value === 'number' ? value : 0;
  const object = value as Record<string, unknown>;
  const wrong = (is: boolean, what: string) => (is ? [`${where}: ${what}`] : []);
  return Object.entries(rule).flatMap(([word, wanted]): string[] => {
    if (TOLD.has(word)) return [];
    const some = wanted as Rule[];
    switch (word) {
      case '$ref':
        return check(value, definitions[String(wanted).split('/').at(-1)!]!, where);
      case 'type': {
        const type = items ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
        return wrong(type !== wanted, `is no ${wanted}`);
      }
      case 'pattern':
        return wrong(
          text === undefined || !new RegExp(String(wanted)).test(text),
          'has other signs',
        );
      case 'minLength':
        return wrong((text ?? '').length < Number(wanted), 'is too short');
      case 'maxLength':
        return wrong((text ?? '').length > Number(wanted), 'is too long');
      case 'minimum':
        return wrong(number < Number(wanted), 'is too small');
      case 'maximum':
        return wrong(number > Number(wanted), 'is too large');
      case 'enum':
        return wrong(!(wanted as unknown[]).includes(value), 'is none of those');
      case 'format':
        return wrong(!URL.canParse(text ?? ''), 'is no address');
      case 'minItems':
        return wrong((items ?? []).length < Number(wanted), 'has too few');
      case 'maxItems':
        return wrong((items ?? []).length > Number(wanted), 'has too many');
      case 'items':
        return (items ?? []).flatMap((one, at) => check(one, wanted as Rule, `${where} ${at}`));
      case 'required':
        return (wanted as string[]).flatMap((name) => wrong(!(name in object), `has no ${name}`));
      case 'properties':
        return Object.entries(wanted as Record<string, Rule>).flatMap(([name, inner]) =>
          name in object ? check(object[name], inner, `${where} ${name}`) : [],
        );
      case 'additionalProperties': {
        const known = Object.keys(rule.properties as Rule);
        return Object.keys(object).flatMap((name) => wrong(!known.includes(name), `has ${name}`));
      }
      case 'anyOf':
      case 'oneOf': {
        const good = some.filter((one) => check(value, one, where).length === 0).length;
        return wrong(word === 'anyOf' ? good === 0 : good !== 1, 'fits none of them');
      }
      default:
        throw new Error(`The schema has a new word: ${word}`);
    }
  });
}
