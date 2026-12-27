# Run Passport Clarity on your PC

These instructions are written for Windows. The Node.js commands also work on macOS and Linux.

## 1. Extract the ZIP

Right-click the ZIP and choose **Extract All**. Open the extracted `atlas-passport-frontend` folder. You should see `README.md`, `package.json`, `start-local.bat` and the `apps` folder together.

Run the project from the extracted folder, rather than from Windows' ZIP preview. Do not double-click `index.html`: its data requests need a local HTTP server.

## 2. Install Node.js

Install the current **LTS** Windows installer from https://nodejs.org/en/download. This project supports Node.js 22 or newer. npm is included with Node.js. Close and reopen your terminal after installation.

Check the installation:

```powershell
node --version
npm.cmd --version
```

## 3. Install the development packages

Open Command Prompt or PowerShell in the extracted project folder. In File Explorer, you can click the address bar, type `cmd` and press Enter.

```powershell
npm.cmd ci
```

This installs the exact JavaScript development-tool versions from `package-lock.json`. Prettier is the only npm package required by the tooling. D3 and TopoJSON are already bundled with the frontend.

`pip install -r requirements.txt` does not replace `npm ci`: pip installs Python packages, while npm installs JavaScript tools.

## 4. Start the site

```powershell
npm.cmd run dev
```

Open http://127.0.0.1:3000 in Chrome or Edge. Keep the terminal open while you use the site. Stop it with **Ctrl+C**.

After Node.js is installed, `start-local.bat` is a shortcut for dependency setup and starting the server. It leaves the terminal open so you can see errors.

## 5. Edit and debug

Open the extracted folder in VS Code or another editor:

- Edit `apps/web/index.html` for markup.
- Edit `apps/web/style.css` for design and mobile layouts.
- Edit `apps/web/app.js` for globe/atlas rendering and behavior.
- Inspect `apps/web/assets/` for the bundled datasets and libraries.

Save changes and refresh the browser; this lightweight server does not provide hot reload.

In Chrome or Edge, press **F12** or **Ctrl+Shift+I**:

- **Console:** inspect JavaScript errors and logs.
- **Sources:** open `app.js`, set breakpoints and step through functions such as `setView`, `selectDestination` and `renderGlobe`.
- **Network:** check that `world.json`, `world-low.json`, `matrix.csv`, `metadata.json` and `india-boundary.json` return HTTP 200.
- **Device toolbar (Ctrl+Shift+M):** check phone widths, then test on a physical phone when possible.

Run checks and formatting from the project root:

```powershell
npm.cmd run check
npm.cmd run format:check
npm.cmd run format
```

## 6. Optional: Python requirements

**Skip this section if you only want to run, edit or debug the frontend.** The Python packages are only for regenerating the India boundary asset with `scripts/update-india-boundary.py`.

With Python 3.10 or newer installed, create a virtual environment and install the packages:

```powershell
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

`requirement.txt` is also included as an alias, so this works too:

```powershell
.venv\Scripts\python.exe -m pip install -r requirement.txt
```

The requirements install `pyshp` and `shapely`. To regenerate boundary data, follow [docs/data-sources.md](docs/data-sources.md). The current boundary data is already included; there is no need to regenerate it just to run the app.

## 7. Alternative: run with Python only

If Python is already installed and you only want to view the frontend, no third-party packages are required:

```powershell
py -m http.server 3000 --bind 127.0.0.1 --directory apps/web
```

Open http://127.0.0.1:3000. This option does not run the Node-based checks or formatter. On macOS/Linux, use `python3` instead of `py`.

## 8. Optional: build or use Docker

To create a static hosting folder:

```powershell
npm.cmd run build
npm.cmd run preview
```

`dist/` will contain the deployable frontend. Docker instructions are in [docs/deployment.md](docs/deployment.md); Docker is optional for local development.

## Troubleshooting

| Problem                                         | What to do                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `node` or `npm` is not recognized               | Install Node.js LTS and reopen the terminal.                                                      |
| PowerShell says `npm.ps1` cannot run            | Use `npm.cmd` as shown above, or use Command Prompt. No policy change is needed.                  |
| The terminal cannot find `package.json`         | Change into the extracted folder containing that file.                                            |
| A blank map appears after opening the HTML file | Start a server and use the HTTP address instead of a `file://` address.                           |
| Port 3000 is already in use                     | Stop the other server, or use `$env:PORT=3005; npm.cmd run dev` in PowerShell and open port 3005. |
| A saved passport keeps reappearing              | Choose another passport, or clear local site data in the browser.                                 |
| Styling or scripts appear out of date           | Refresh with Ctrl+F5; disable cache in DevTools while debugging.                                  |
| The font looks slightly different offline       | Google Fonts could not load; the interface is using system fallback fonts.                        |

No GitHub or Google sign-in is required to run this package.
