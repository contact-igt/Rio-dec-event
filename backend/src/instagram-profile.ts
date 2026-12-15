const reservedPaths = new Set(["accounts", "about", "developer", "direct", "explore", "p", "reel", "reels", "stories", "tv"]);

export function normalizeInstagramProfile(input: unknown) {
  if (typeof input !== "string" || input.length > 500) return;
  const match = /^https:\/\/(?:www\.)?instagram\.com\/([a-z\d_](?:[a-z\d_.]{0,28}[a-z\d_])?)\/?(?:\?[^#\s]*)?$/i.exec(input.trim());
  if (!match) return;
  const username = match[1].toLowerCase();
  if (reservedPaths.has(username) || username.includes("..")) return;
  return { username, url: `https://www.instagram.com/${username}/` };
}
