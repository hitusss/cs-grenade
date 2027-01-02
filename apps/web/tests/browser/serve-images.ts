import { afterEach, beforeEach, vi } from "vite-plus/test";

import { radarImage } from "./radar-image";

const servedImage = radarImage();

beforeEach(() =>
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        const image = document.createElement("img");
        Object.defineProperty(image, "src", {
          set: () => {
            image.setAttribute("src", servedImage);
          },
        });

        return image;
      }
    },
  ),
);

afterEach(() => vi.unstubAllGlobals());
