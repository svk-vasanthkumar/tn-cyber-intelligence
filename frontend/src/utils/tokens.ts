// Resolve the selected palette before the root layout effect applies a theme change.
export function tokenValue(mode: 'dark' | 'light', key: string) {
  const sample =
    document.getElementById(mode + '-tokens') ?? document.documentElement
  return getComputedStyle(sample)
    .getPropertyValue('--' + key)
    .trim()
    .toUpperCase()
}
