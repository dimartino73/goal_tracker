// Dagräknare som Mac-app. Ett tunt skal runt webbappen: den byggs med
// `vite build --mode electron` till desktop/web/ och laddas som lokala filer.
// All logik (timer, synk, statistik) är densamma som i webben.
const { app, BrowserWindow, Menu, Tray, nativeImage, ipcMain, powerSaveBlocker, shell } = require("electron");
const path = require("node:path");

// Timerns ljud ska fungera utan ett första klick (i webben kräver Safari/Chrome det).
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let tray = null;
let blockerId = null;
let pinned = false;          // "Ligg alltid överst" från menyn
let quitting = false;
let timer = { active: false, paused: false, title: "" };

const INDEX = path.join(__dirname, "web", "index.html");

function createWindow() {
  win = new BrowserWindow({
    width: 420,
    height: 780,
    minWidth: 340,
    minHeight: 480,
    resizable: true,
    title: "Dagräknare",
    backgroundColor: "#f2f2f7",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Timern ska gå i takt och låta även när fönstret ligger bakom andra.
      backgroundThrottling: false,
    },
  });
  win.once("ready-to-show", () => win.show());
  win.loadFile(INDEX);

  // Bara appens egna filer i fönstret. Länkar ut öppnas i webbläsaren.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("file://")) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    }
  });

  // Stäng = göm. Passet lever i fönstret; stängs det på riktigt försvinner passet.
  win.on("close", (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
  applyOnTop();
}

function showWindow() {
  if (!win) createWindow();
  win.show();
  win.focus();
}

/** Överst när användaren valt det, eller medan ett pass pågår. */
function applyOnTop() {
  if (!win) return;
  const onTop = pinned || timer.active;
  win.setAlwaysOnTop(onTop, "floating");
  win.setVisibleOnAllWorkspaces(onTop, { visibleOnFullScreen: true });
}

/** Håller skärmen tänd medan ett pass går (inte när det är pausat). */
function applyPowerSave() {
  const want = timer.active && !timer.paused;
  if (want && blockerId === null) blockerId = powerSaveBlocker.start("prevent-display-sleep");
  if (!want && blockerId !== null) {
    if (powerSaveBlocker.isStarted(blockerId)) powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
}

function updateTray() {
  if (!tray) return;
  tray.setTitle(timer.title ? ` ${timer.title}` : " ⏱", { fontType: "monospacedDigit" });
  tray.setToolTip(timer.title || "Dagräknare");
}

function buildMenus() {
  const onTopItem = {
    label: "Ligg alltid överst",
    type: "checkbox",
    checked: pinned,
    click: (item) => { pinned = item.checked; applyOnTop(); buildMenus(); },
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: "appMenu" },
    { role: "editMenu" },
    { label: "Visa", submenu: [onTopItem, { type: "separator" }, { role: "reload", label: "Ladda om" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }] },
    { role: "windowMenu" },
  ]));
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: "Visa Dagräknare", click: showWindow },
    onTopItem,
    { type: "separator" },
    { label: "Avsluta", click: () => { quitting = true; app.quit(); } },
  ]));
}

ipcMain.on("timer-state", (_e, state) => {
  timer = {
    active: Boolean(state && state.active),
    paused: Boolean(state && state.paused),
    title: String((state && state.title) || "").slice(0, 40),
  };
  updateTray();
  applyOnTop();
  applyPowerSave();
});

app.on("second-instance", showWindow);
app.on("activate", showWindow);
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => { /* Mac: appen lever kvar i menyraden */ });

app.whenReady().then(() => {
  // Tom bild: menyraden visar bara text (fas och tid kvar), som en klocka.
  tray = new Tray(nativeImage.createEmpty());
  tray.on("click", showWindow);
  updateTray();
  buildMenus();
  createWindow();
});
