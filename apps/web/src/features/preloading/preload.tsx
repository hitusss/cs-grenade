import { PreloadComponents } from "./preload-components";
import { PreloadMapMedia } from "./preload-map-media";
import { PreloadQueries } from "./preload-queries";

export function Preload() {
  return (
    <>
      <PreloadQueries />
      <PreloadMapMedia />
      <PreloadComponents />
    </>
  );
}
