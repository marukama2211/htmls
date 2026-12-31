# Third-Party Notices

This repository includes UI components adapted from open-source component registries and builds the portal application (`portal/`) using third-party npm packages.

## Adapted UI Components & Utilities (`portal/src/`)

### Tealmac UI
- **Source**: https://ui.tealmac.com/
- **License**: MIT License
- **Files**:
  - `portal/src/components/tealmac/spotlight-card.tsx`
  - `portal/src/components/tealmac/animated-grid-pattern.tsx`
  - `portal/src/hooks/use-theme-transition.ts`
  - `portal/src/hooks/use-hotkey.ts`
  - `portal/src/hooks/use-debounced-value.ts`

### Ballmac UI
- **Source**: https://github.com/vamsiy78/ballmac-ui
- **License**: MIT License (Copyright (c) 2026 Ballmac)
- **Files**:
  - `portal/src/components/tealmac/search-field.tsx` (adapted for this portal)

## Portal npm Dependencies (`portal/package-lock.json`)

The portal build uses npm packages pinned in `portal/package-lock.json`. Most runtime and build dependencies (`react`, `react-dom`, `motion`, `lucide-react`, `clsx`, `tailwind-merge`, `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, etc.) are licensed under the **MIT** or **ISC** licenses.

Notable non-MIT/ISC build-time transitive dependencies present in `portal/package-lock.json`:

| Package | License | Scope |
| --- | --- | --- |
| `lightningcss` (and platform binaries) | MPL-2.0 | Build-time CSS bundling (Tailwind CSS v4) |
| `caniuse-lite` | CC-BY-4.0 | Build-time browser feature data |
| `typescript` | Apache-2.0 | Build-time type checking |
| `baseline-browser-mapping` | Apache-2.0 | Build-time browser baseline data |
| `detect-libc` | Apache-2.0 | Build-time native binary detection |
| `graceful-fs` | BlueOak-1.0.0 | Build-time filesystem helper |
| `source-map-js` | BSD-3-Clause | Build-time source map helper |
| `tslib` | 0BSD | Build-time TypeScript helper |
