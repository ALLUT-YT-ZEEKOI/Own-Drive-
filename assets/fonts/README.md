# Fonts

The site uses the brand typeface **Poppins** (400/500/600/700, from the brand book) and **Caveat** (600) for the handwritten "Here's the key." line. Both currently load from Google Fonts in `index.html`.

To self-host them:

1. Download the `.woff2` files for Poppins (400, 500, 600, 700) and Caveat (600) into this folder.
2. Add `@font-face` rules at the top of `css/style.css` pointing to `../assets/fonts/<file>.woff2` with `font-display: swap`.
3. Remove the two Google Fonts `preconnect` links and the stylesheet link from `index.html`.
