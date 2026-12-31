import { vi } from "vite-plus/test";

export const holdImages = () => {
  const images: HTMLImageElement[] = [];
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        const image = document.createElement("img");
        Object.defineProperty(image, "src", { writable: true });
        images.push(image);

        return image;
      }
    },
  );

  return images;
};
