/** Sort sizes numerically when they look like numbers ("8", "9.5", "M 10"), else alphabetically. */
export function sortSizes(sizes: string[]): string[] {
  const num = (s: string) => {
    const m = s.match(/\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const order = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
  return [...sizes].sort((a, b) => {
    const na = num(a);
    const nb = num(b);
    if (na != null && nb != null) return na - nb;
    const ia = order.indexOf(a.toUpperCase());
    const ib = order.indexOf(b.toUpperCase());
    if (ia >= 0 && ib >= 0) return ia - ib;
    return a.localeCompare(b);
  });
}
