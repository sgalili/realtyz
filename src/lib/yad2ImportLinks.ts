/**
 * Link shapes the Yad2 importers accept. Kept in one place so the on-screen rule
 * ("show the import button only for a valid link") and the request that reaches
 * the discovery function can never disagree.
 */

/** A single ad page: an item page or one of the short share forms the importer resolves. */
export const yad2ItemUrlPattern = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*yad2\.co\.il\/(?:(?:realestate\/)?item\/\S+|s\/\S+|share\/\S+)/i;

/** An office page: https://<sub.>yad2.co.il/realestate/agency/<id>. */
export const yad2AgencyUrlPattern = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)*yad2\.co\.il\/realestate\/agency\/[^/?#\s]+/i;

export const isYad2ItemUrl = (raw: string) => yad2ItemUrlPattern.test(raw.trim());

export const isYad2AgencyUrl = (raw: string) => yad2AgencyUrlPattern.test(raw.trim());

/** The discovery function requires a full https URL, so pasted links get the scheme back. */
export const agencyUrlForRequest = (raw: string) => {
  const value = raw.trim();
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
};

/**
 * A pasted share often brings Yad2's text with it ("מצאתי מודעה שתעניין אותך ביד2 ..."): keep only the link itself,
 * without the words around it or a trailing dot or bracket. Text with no Yad2 link comes back as typed.
 */
export const cleanYad2Paste = (raw: string) => {
  const found = raw.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*yad2\.co\.il\/[^\s<>"'״”]*/i)?.[0];
  if (!found) return raw;
  const url = found.replace(/[.,;:!?)\]}״”'"]+$/, '');
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
};
