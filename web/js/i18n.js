/** Turns keys into text for one language. Pure, so the Node tests use it too. */
export class Translator {
  constructor(language, messages) {
    this.language = language;
    this.messages = messages;
    this.numbers = new Intl.NumberFormat(language);
    this.plurals = new Intl.PluralRules(language);
  }

  has(key) {
    return this.find(key) !== undefined;
  }

  find(key) {
    return key.split('.').reduce((node, part) => node?.[part], this.messages);
  }

  number(value) {
    return this.numbers.format(value);
  }

  /** `{name}` takes a parameter. A message with `one` and `other` picks by `params.count`. */
  text(key, params = {}) {
    let message = this.find(key);
    if (message && typeof message === 'object') {
      message = message[this.plurals.select(params.count)] ?? message.other;
    }
    if (typeof message !== 'string') throw new Error(`missing text: ${key} (${this.language})`);
    return message.replace(/\{([\w-]+)\}/g, (_, name) => {
      const value = params[name];
      if (value === undefined) throw new Error(`missing {${name}} for ${key} (${this.language})`);
      return typeof value === 'number' ? this.number(value) : value;
    });
  }
}

const loaded = new Map();

export async function loadTranslator(language) {
  if (!loaded.has(language)) {
    const response = await fetch(new URL(`../i18n/${language}.json`, import.meta.url));
    if (!response.ok) throw new Error(`i18n: HTTP ${response.status}`);
    loaded.set(language, new Translator(language, await response.json()));
  }
  return loaded.get(language);
}
