export function shouldAutoOpenAnalysis(url: URL): boolean {
  return url.searchParams.get('analysis') === '1';
}
