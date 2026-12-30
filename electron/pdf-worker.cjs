const { BrowserWindow } = require('electron');

let workerWin = null;
let workerQueue = Promise.resolve();

function getOrCreatePdfWorker() {
  if (workerWin && !workerWin.isDestroyed()) {
    return workerWin;
  }
  workerWin = new BrowserWindow({
    show: false,
    width: 1240,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  workerWin.on('closed', () => {
    workerWin = null;
  });
  return workerWin;
}

/**
 * Renders an HTML document to a PDF buffer in a reusable hidden background
 * Electron BrowserWindow without blocking the visible application UI.
 */
function renderHtmlToPdfBuffer(html, options = {}) {
  const job = workerQueue.then(async () => {
    const win = getOrCreatePdfWorker();
    const pageSize = options.pageSize === 'Legal' ? 'Legal' : 'A4';
    const landscape = Boolean(options.landscape);
    const noMargin = options.noMargin !== false;

    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const buffer = await win.webContents.printToPDF({
      printBackground: options.printBackground !== false,
      landscape,
      pageSize,
      preferCSSPageSize: true,
      margins: noMargin
        ? { top: 0, bottom: 0, left: 0, right: 0 }
        : { top: 0.15, bottom: 0.15, left: 0.15, right: 0.15 },
    });
    return buffer;
  });

  workerQueue = job.catch(() => {});
  return job;
}

function destroyPdfWorker() {
  if (workerWin && !workerWin.isDestroyed()) {
    try {
      workerWin.destroy();
    } catch {}
  }
  workerWin = null;
}

module.exports = {
  getOrCreatePdfWorker,
  renderHtmlToPdfBuffer,
  destroyPdfWorker,
};
