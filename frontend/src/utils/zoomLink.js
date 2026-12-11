export function zoomLink(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['zoom.us', 'zoom.com'].some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`))
      ? url.href : '';
  } catch { return ''; }
}
