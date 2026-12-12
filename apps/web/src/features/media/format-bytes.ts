/** A file size as people read it, such as `512 KiB` or `2 MiB`. */
export const formatBytes = (bytes: number): string => {
  const mebibytes = bytes / (1024 * 1024);
  if (mebibytes < 1) return `${Math.round(bytes / 1024)} KiB`;
  return Number.isInteger(mebibytes) ? `${mebibytes} MiB` : `${mebibytes.toFixed(1)} MiB`;
};
