const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WEB_DIST_DIR = path.join(__dirname, 'web-dist');
const ICON_PATH = path.join(__dirname, 'icon.png');
const PREFERRED_PORT = 14580; // Puerto fijo para conservar sesión en localStorage

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.wasm': 'application/wasm',
    '.map': 'application/json',
};

let mainWindow = null;
let localServer = null;

// Evitar que se abran múltiples ventanas duplicadas al hacer doble clic en el ícono
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });
}

function startStaticSpaServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            try {
                const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
                let reqPath = decodeURIComponent(urlObj.pathname);
                if (reqPath === '/' || reqPath === '') {
                    reqPath = '/index.html';
                }

                let filePath = path.normalize(path.join(WEB_DIST_DIR, reqPath));
                if (!filePath.startsWith(WEB_DIST_DIR)) {
                    res.writeHead(403);
                    res.end('Forbidden');
                    return;
                }

                // Fallback SPA para todas las rutas de Expo Router (/dashboard, /reportes, /login, etc.)
                if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
                    filePath = path.join(WEB_DIST_DIR, 'index.html');
                }

                const ext = path.extname(filePath).toLowerCase();
                const contentType = MIME_TYPES[ext] || 'application/octet-stream';

                res.writeHead(200, {
                    'Content-Type': contentType,
                    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
                });
                fs.createReadStream(filePath).pipe(res);
            } catch (err) {
                res.writeHead(500);
                res.end('Internal Server Error');
            }
        });

        server.on('error', (err) => {
            // Si el puerto fijo está ocupado, usar uno libre automáticamente
            if (err.code === 'EADDRINUSE') {
                server.listen(0, '127.0.0.1', () => {
                    const addr = server.address();
                    resolve({ server, port: addr.port });
                });
            } else {
                reject(err);
            }
        });

        server.listen(PREFERRED_PORT, '127.0.0.1', () => {
            resolve({ server, port: PREFERRED_PORT });
        });
    });
}

function buildAppMenu() {
    const template = [
        {
            label: 'ResiFlow',
            submenu: [
                { label: 'Recargar Pantalla', accelerator: 'CmdOrCtrl+R', role: 'reload' },
                { label: 'Pantalla Completa', accelerator: 'F11', role: 'togglefullscreen' },
                { type: 'separator' },
                { label: 'Acercar', accelerator: 'CmdOrCtrl+Plus', role: 'zoomIn' },
                { label: 'Alejar', accelerator: 'CmdOrCtrl+-', role: 'zoomOut' },
                { label: 'Tamaño Normal', accelerator: 'CmdOrCtrl+0', role: 'resetZoom' },
                { type: 'separator' },
                { label: 'Salir', accelerator: 'Alt+F4', role: 'quit' },
            ],
        },
        {
            label: 'Edición',
            submenu: [
                { label: 'Cortar', role: 'cut' },
                { label: 'Copiar', role: 'copy' },
                { label: 'Pegar', role: 'paste' },
                { label: 'Seleccionar Todo', role: 'selectAll' },
            ],
        },
    ];

    // Solo mostrar herramientas de desarrollador si se corre sin empaquetar
    if (!app.isPackaged) {
        template.push({
            label: 'Desarrollo',
            submenu: [{ label: 'DevTools', accelerator: 'F12', role: 'toggleDevTools' }],
        });
    }

    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
    if (!fs.existsSync(path.join(WEB_DIST_DIR, 'index.html'))) {
        dialog.showErrorBox(
            'Build Web Faltante',
            'No se encontró web-dist/index.html. Ejecuta "npm run build:win" o "npm run dev" dentro de desktop/.'
        );
        app.quit();
        return;
    }

    const { server, port } = await startStaticSpaServer();
    localServer = server;
    const appUrl = `http://127.0.0.1:${port}`;

    mainWindow = new BrowserWindow({
        width: 1280,
        height: 820,
        minWidth: 960,
        minHeight: 640,
        title: 'ResiFlow — Administración Residencial',
        backgroundColor: '#0F172A',
        icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
        show: false,
        autoHideMenuBar: true, // Barra limpia (se muestra al presionar Alt)
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    buildAppMenu();

    // Manejo inteligente de ventanas emergentes:
    // - about:blank / vacío => permite abrir la vista de impresión PDF (window.print)
    // - Links externos (WhatsApp, tel:, mailto:, documentos PDF) => los abre en el navegador/app del SO
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (!url || url === 'about:blank') {
            return {
                action: 'allow',
                overrideBrowserWindowOptions: {
                    width: 900,
                    height: 720,
                    title: 'Imprimir / Guardar PDF — ResiFlow',
                    autoHideMenuBar: true,
                    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
                },
            };
        }

        if (
            url.startsWith('https://') ||
            url.startsWith('http://') ||
            url.startsWith('mailto:') ||
            url.startsWith('tel:')
        ) {
            void shell.openExternal(url);
            return { action: 'deny' };
        }

        return { action: 'deny' };
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow.maximize();
        mainWindow.show();
    });

    if (!app.isPackaged) {
        mainWindow.webContents.openDevTools({ mode: 'detach' });
    }

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    await mainWindow.loadURL(appUrl);
}

app.whenReady().then(() => {
    void createMainWindow();
});

app.on('window-all-closed', () => {
    if (localServer) {
        try {
            localServer.close();
        } catch {}
    }
    if (process.platform !== 'darwin') {
        app.quit();
    }
});