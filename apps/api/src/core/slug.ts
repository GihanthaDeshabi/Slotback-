/** "Opal & Co" -> "opal-co". Never empty. */
export const slugBase = (name: string) =>
  name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'business';

/** The first free address: opal, opal-2, opal-3 ... `taken` holds the addresses already in use. */
export function freeSlug(base: string, taken: ReadonlySet<string>) {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
