export function deskToken(slug: string | null, token: string): string {
  return slug ? slug + "." + token : token;
}
