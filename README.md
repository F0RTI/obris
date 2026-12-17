# React Rich Text example

Here we have simplest Lexical setup in rich text configuration (`@lexical/rich-text`) with history (`@lexical/history`) and accessibility (`@lexical/dragon`) features enabled.

## Build Obris

Use Node.js 22.12 or newer and run `npm ci` first.

- `npm start` starts the development server.
- `npm run build` creates the web app in `dist/`.
- `npm run build:win` packages the same editor for Windows x64 in
  `release/Obris-win32-x64/`. The first build downloads Electron.

Launch `Obris.exe` from that folder. To distribute the app, copy or zip the
entire folder including its DLLs and resources. The build is unsigned and
does not require an installer. Rebuilding replaces the output folder.

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/facebook/lexical/tree/main/examples/react-rich?file=src/main.tsx)
