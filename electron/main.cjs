// Fenêtre Windows de TRIADE : affiche le jeu (un seul fichier HTML), sans réseau ni accès au PC.
const { app, BrowserWindow, Menu, shell, session } = require('electron');
const path = require('node:path');

const SITES = ['claude.ai', 'gemini.google.com', 'web.snapchat.com', 'chatgpt.com', 'chat.mistral.ai', 'copilot.microsoft.com'];
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('force_high_performance_gpu');

let win = null;
if (!app.requestSingleInstanceLock()) app.exit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const permis = p => ['fullscreen', 'clipboard-read', 'clipboard-sanitized-write'].includes(p);
  session.defaultSession.setPermissionRequestHandler((_w, p, rep) => rep(permis(p)));
  session.defaultSession.setPermissionCheckHandler((_w, p) => permis(p));
  win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 960, minHeight: 540, show: false, backgroundColor: '#0a0705', title: 'TRIADE',
    icon: path.join(__dirname, 'icone.ico'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    try { const u = new URL(url); if (u.protocol === 'https:' && SITES.includes(u.hostname)) void shell.openExternal(url); } catch { /* adresse invalide */ }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } });
  void win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
