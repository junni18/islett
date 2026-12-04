# Islet website design system

**Product name** Islet  
**Tagline** A little island. Endless possibilities.  
**Scope** The Islet marketing website and its interactive browser demo.

[Primary website](https://islet.lspu.site/) · [aaPanel deployment guide](DEPLOY.md) · [Logo asset](public/assets/islet-icon.png)

## Brand and visual direction

Use the supplied Islet mark, a near-black rounded square with a white pill and a short gray bar underneath. Use the same image for the header, footer, and favicon. The source PNG is 73 × 73 px and displays at 34 × 34 px, or 30 × 30 px on small screens. Pair it with the Islet wordmark using a 10 px gap. When the adjacent wordmark already gives the link its name, use empty image alt text.

The page uses warm off-white surfaces, deep evergreen text, soft green accents, and room around the product preview. The simulated desktop is the main visual. Use the logo's original colors across page and demo themes.

## Website colors

| Role | Value | Typical use |
| --- | --- | --- |
| Page background | `#F6F8F3` | Canvas and navigation |
| Surface | `#FFFFFF` | Features section and outlined button |
| Default border | `#DBE4D8` | Base border token |
| Text | `#182A21` | Headings and primary copy |
| Muted text | `#4D6256` | Secondary copy |
| Primary action | `#204E35` | Main hero button with white text |
| Primary hover | `#2D6B49` | Main button hover |
| Headline accent | `#337748` | The second line of the tagline |
| Accent | `#B9F474` | CTA band button and demo focus |
| Accent ink | `#162D1E` | Dark text over lime accents |
| Page focus | `#27743C` | Keyboard focus outline on light surfaces |
| Feature card | `#F7F9F5` | Standard cards |
| Highlight card | `#E8F2E5` | Wide Search feature |
| Demo chrome | `#142C23` | Preview header and mode bar |
| CTA band | `#1E492F` | Dark section above the FAQ |

Keep the page palette in the root CSS variables. The preview theme controls should recolor the island widget inside the demo.

## Typography

Use the bundled variable Montserrat font with system-ui and sans-serif fallbacks. The site uses Montserrat for text, buttons, and keyboard hints.

| Role | Current styling |
| --- | --- |
| Hero headline | 760 weight, 1.025 line height, tight tracking. Desktop size uses `clamp(3.25rem, 7vw, 6rem)`. At 470 px and below, use `clamp(2.8rem, 13vw, 3.75rem)`. |
| Section heading | 750 weight, `clamp(2rem, 4vw, 3.25rem)`, 1.08 line height |
| Feature heading | 1.08 rem, 1.22 line height |
| Hero description | 1.05 rem, 1.75 line height, 540 px maximum width |
| Feature copy | 0.91 rem, 1.65 line height |
| Button | 0.85 rem, 700 weight. Use shorter labels on compact screens. |
| Navigation | 0.89 rem, 550 weight |

## Layout and components

- **Page order** Header, hero, interactive desktop demo, features, auto-hide illustration, trial and demo CTA, FAQ, footer.
- **Content width** Use a 1,190 px maximum. Side gutters are 36 px on wide screens, 24 px at 1,000 px and below, and 16 px at 470 px and below.
- **Hero** Center the text and actions on desktop. Left-align them at 770 px and below. Keep the two tagline sentences visually distinct and allow them to wrap on small screens.
- **Buttons** Use a 9 px corner radius and a 46 px base minimum height. The primary hero button uses 52 px before mobile overrides. Retain primary filled, secondary outlined, and text-link treatments.
- **Demo** Cap the preview frame at 970 px wide with a 20 px radius. The illustrated desktop is 318 px high at desktop widths and 300 px on small screens. Center the island 24 px from the top with a 345 px maximum width, 12 px internal padding, and 18 px corners.
- **Features** Use a 14 px grid gap and 14 px card radius. The desktop grid has three columns with the Search card spanning two. Use two columns at 770 px and below and one at 470 px and below.
- **FAQ and footer** Use native expandable FAQ rows with light dividers. The footer repeats the mark and wordmark.

## Interactive demo

The demo starts in Search and uses four mode buttons. Search filters sample apps, Dock shows sample app shortcuts, Calendar allows month and date selection, and Media has sample playback controls. Keep the active mode and active theme exposed through `aria-pressed`. The three theme buttons remain labeled for screen readers when their text is hidden on mobile.

| Token | Dark | Light | Neon |
| --- | --- | --- | --- |
| `--demo-bg` | `#0C1310` | `#F6FBF5` | `#071210` |
| `--demo-fg` | `#EDF7EF` | `#153623` | `#EDFFF9` |
| `--demo-muted` | `#A8BDB2` | `#436555` | `#89DCB9` |
| `--demo-surface` | `#1E3028` | `#E3EFE4` | `#133227` |
| `--demo-hover` | `#31483B` | `#D5E9D8` | `#204D3A` |
| `--demo-edge` | `#6CA37A` | `#85A88B` | `#57E8AB` |
| `--demo-accent` | `#B9F474` | `#A4E696` | `#7CFFB7` |

Retain the keyboard skip link, visible focus rings, native FAQ controls, and reduced-motion support. After editing, check the header, tagline, demo controls, and FAQ at desktop and mobile widths. Tab through the page and confirm all four modes and three themes still work.

## Where to edit

The primary website is served by the Node.js project in `web`. Follow the [aaPanel deployment guide](DEPLOY.md) to configure and run it. The site includes the Windows installer, browser demo, support, and checkout.

| File | Contents |
| --- | --- |
| `dist/index.html` | Brand, page copy, section order, demo controls, and FAQ |
| `dist/styles.css` | Colors, typography, spacing, responsive layout, and demo themes |
| `dist/demo.js` | Demo views, sample data, and theme switching |
| `dist/assets/islet-icon.png` | Islet brand mark |
| `dist/assets/montserrat.woff2`, `dist/assets/lucide.min.js` | Local font and icon library |

The later light-page rules in `dist/styles.css` override earlier base rules. Check both layers when adjusting a style. The live site is private, so use the source checkout for local review.
