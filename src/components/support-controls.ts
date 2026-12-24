// Amount tiles and payment-method choices, shared by the live support form and the homepage demo.

/** The demo card is denser than the live form; only the height differs. */
const TILE_HEIGHT = { compact: "h-[50px]", regular: "h-[60px]" };

/** A bundle, or the custom amount: lilac-soft with an iris edge when picked, like the setup's option tiles. */
export const bundleTile = (size: keyof typeof TILE_HEIGHT, active: boolean) =>
  `flex ${TILE_HEIGHT[size]} min-w-0 flex-col items-center justify-center rounded-xl border text-center transition duration-200 ${
    active ? "border-iris bg-lilac-soft ring-4 ring-iris/10" : "border-line bg-white hover:border-ink/30"
  }`;

/** One payment method in the pill-shaped selector, at least 44px high for touch. */
export const METHOD_CHOICE = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold";
