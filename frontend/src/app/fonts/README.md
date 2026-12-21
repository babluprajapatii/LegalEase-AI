# Self-Hosted Web Fonts (SIL Open Font License 1.1)

These minimal `latin` WOFF2 font subsets are self-hosted via `next/font/local` in `frontend/src/app/layout.tsx` to eliminate external Google Fonts requests, reduce cold-load LCP/font latency, prevent font-swap layout shifts, and keep builds offline/hermetic.

| File | Font Family | Weight / Style | License |
|---|---|---|---|
| `inter-latin.woff2` | Inter (variable) | 400–700, normal | SIL OFL 1.1 |
| `playfair-display-700-latin.woff2` | Playfair Display | 700, normal | SIL OFL 1.1 |
| `source-serif-4-latin.woff2` | Source Serif 4 | 400, normal | SIL OFL 1.1 |
| `source-serif-4-italic-latin.woff2` | Source Serif 4 | 400, italic | SIL OFL 1.1 |
| `jetbrains-mono-500-latin.woff2` | JetBrains Mono | 500, normal | SIL OFL 1.1 |

Sources:
- Inter: https://github.com/rsms/inter (served via Google Fonts)
- Playfair Display: https://github.com/clauseggers/Playfair (served via Google Fonts)
- Source Serif 4: https://github.com/adobe-fonts/source-serif (served via Google Fonts)
- JetBrains Mono: https://github.com/JetBrains/JetBrainsMono (served via Google Fonts)
