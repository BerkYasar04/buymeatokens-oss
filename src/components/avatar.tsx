import Image from "next/image";
import { initials } from "@/lib/format";

export function Avatar({
  name,
  url,
  imageSize,
  className = "size-11 text-sm",
}: {
  name: string;
  url: string | null;
  imageSize?: number;
  className?: string;
}) {
  if (url) {
    // Opt in at fixed-size call sites; other avatar sizes and external hosts keep their existing rendering.
    if (imageSize && /^https:\/\/avatars\.githubusercontent\.com\/u\/\d+(?:\?[^#]*)?$/.test(url)) {
      const source = new URL(url);
      source.search = "?v=4";
      return <Image src={source.toString()} alt="" width={imageSize} height={imageSize} className={`shrink-0 rounded-xl object-cover ${className}`} />;
    }
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className={`shrink-0 rounded-xl object-cover ${className}`} />;
  }
  return (
    <span
      aria-hidden
      className={`inline-grid shrink-0 place-items-center rounded-xl bg-lilac font-bold tracking-[-0.04em] text-ink ${className}`}
    >
      {initials(name || "?")}
    </span>
  );
}
