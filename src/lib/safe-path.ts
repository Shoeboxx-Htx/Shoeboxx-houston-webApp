/** A path on this site to send someone back to; anything else becomes /shop. */
export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw || raw.length > 300 || !/^\/(product|hunt|shop|drops)(\/|$|\?)/.test(raw)) return "/shop";
  return /[\\\s]|\/\//.test(raw) ? "/shop" : raw;
}
