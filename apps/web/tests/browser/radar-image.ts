export const radarImage = (color = "#23314a") => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, 256, 256);

  return canvas.toDataURL("image/png");
};
