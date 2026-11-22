export function userRequestUrls(text: string): Set<string> {
  const urls = new Set<string>();
  for (const value of text.match(/https?:\/\/[^\s，,；;。<>）)]+/giu) ?? []) {
    try {
      urls.add(new URL(value).href);
    } catch {
      // Incomplete URLs still require clarification.
    }
  }
  return urls;
}

export function includesRequestUrl(
  urls: ReadonlySet<string>,
  url: string,
): boolean {
  try {
    return urls.has(new URL(url).href);
  } catch {
    return false;
  }
}
