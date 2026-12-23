const filler = new Set(['a', 'an', 'the', 'for', 'of', 'and', 'to', 'with', 'in', 'on', 'between', 'by']);

/** CAD-147 "Delivery OTP check at the doorstep" becomes cad-147-delivery-otp-check. */
export function branchName(key: string, title: string): string {
  const words = title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !filler.has(word))
    .slice(0, 3);
  return [key.toLowerCase(), ...words].join('-');
}
