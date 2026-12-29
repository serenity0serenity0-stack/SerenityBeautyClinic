import i18n from 'i18next'

/**
 * Translate outside React. The hooks in src/db are plain functions, so they
 * cannot call useTranslation; the default i18next instance is the same one
 * main.tsx configures, and it re-renders nothing on its own — the toast it
 * builds is read once, so the language is whatever is active at that moment.
 */
export const tr = (key: string, options?: Record<string, unknown>): string =>
  i18n.t(key, options) as string
