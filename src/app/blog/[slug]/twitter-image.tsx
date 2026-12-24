// Same preview image for X / Twitter cards.
import Image, { alt as ogAlt, size as ogSize } from "./opengraph-image";

export const alt = ogAlt;
export const size = ogSize;
export const contentType = "image/png";
export const dynamic = "force-dynamic";
export default Image;
