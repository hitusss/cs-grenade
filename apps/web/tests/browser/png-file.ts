export const pngFile = async (name: string, { width }: { readonly width: number }) => {
  const canvas = new OffscreenCanvas(width, 1);
  canvas.getContext("2d")!.fillRect(0, 0, width, 1);

  return new File([await canvas.convertToBlob({ type: "image/png" })], name, { type: "image/png" });
};
