import { es } from './dictionaries/es.ts';

type Translate = (key: string, fallback?: string) => string;
type NamedCategory = { name: string; is_system?: boolean };

/** Built-in categories are stored in English and translated when shown. Personal ones keep their name. */
export function categoryLabel(category: NamedCategory, t: Translate) {
  return category.is_system ? t(`systemCategories.${category.name}`, category.name) : category.name;
}

export function localizeCategories<T extends NamedCategory>(categories: T[], t: Translate): T[] {
  return categories.map((category) => ({ ...category, name: categoryLabel(category, t) }));
}

/** Every name a file may use for a category: the stored one and, when built in, the Spanish one. */
export function categoryNames(category: NamedCategory): string[] {
  const spanish: Record<string, string> = es.systemCategories;
  const translated = category.is_system ? spanish[category.name] : undefined;
  return translated ? [category.name, translated] : [category.name];
}
