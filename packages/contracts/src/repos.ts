/** Projects may list a repo as "delivery-api" or with its group, "shop/delivery-api". */
export function sameRepo(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x === y || x.endsWith(`/${y}`) || y.endsWith(`/${x}`);
}
