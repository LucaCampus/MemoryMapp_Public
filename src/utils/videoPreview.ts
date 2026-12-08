/** Ask Safari to seek past time zero so it paints a frame for a paused video. */
export function videoPreviewSrc(src: string): string {
  return `${src}#t=0.1`
}
