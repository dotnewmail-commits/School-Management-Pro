const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

function parsePdfMediaBoxAndPages(buf) {
  const txt = buf.toString('latin1');
  const pageMatches = txt.match(/\/Type\s*\/Page\b(?!s)/g) || [];
  const mb = txt.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/);
  let widthMm = 0;
  let heightMm = 0;
  if (mb) {
    const wPt = Number(mb[3]) - Number(mb[1]);
    const hPt = Number(mb[4]) - Number(mb[2]);
    widthMm = Math.round((wPt * 25.4 / 72) * 10) / 10;
    heightMm = Math.round((hPt * 25.4 / 72) * 10) / 10;
  }
  return { pages: pageMatches.length, widthMm, heightMm };
}

function buildSyntheticVoucherHtml(count, cssSize, wMm, hMm) {
  const sheets = [];
  for (let i = 1; i <= count; i++) {
    sheets.push(`
      <div class="vsheet" style="width:${wMm}mm;height:${hMm - 0.6}mm;padding:7.62mm;box-sizing:border-box;page-break-after:${i < count ? 'always' : 'auto'};display:grid;grid-template-columns:repeat(3,1fr);gap:3mm;">
        ${[0, 1, 2].map((c) => `
          <div style="border:0.3mm solid #111;padding:2mm;font:7.4pt Arial,sans-serif;">
            <div style="font-weight:bold;text-align:center;">Native Public High School — Copy ${c + 1}</div>
            <div>Student #${i} • Adm ${100 + i} • Bill ${9000 + i}</div>
            <div>Class 1 A • December 2026-2027 • Payable Rs. 3,400</div>
          </div>
        `).join('')}
      </div>
    `);
  }
  return `<!doctype html><html><head><style>@page{size:${cssSize};margin:0;}body{margin:0;padding:0;}</style></head><body>${sheets.join('')}</body></html>`;
}

app.whenReady().then(async () => {
  const outDir = path.join(__dirname, '..', 'release', 'test-pdfs');
  fs.mkdirSync(outDir, { recursive: true });

  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: false } });

  // 1. Verify all 4 paper sizes & orientations via Electron printToPDF (MS Print to PDF backend)
  const configs = [
    { name: 'A4 Landscape', pageSize: 'A4', landscape: true, css: 'A4 landscape', expW: 297, expH: 210 },
    { name: 'A4 Portrait', pageSize: 'A4', landscape: false, css: 'A4 portrait', expW: 210, expH: 297 },
    { name: 'Legal Landscape', pageSize: 'Legal', landscape: true, css: 'legal landscape', expW: 355.6, expH: 215.9 },
    { name: 'Legal Portrait', pageSize: 'Legal', landscape: false, css: 'legal portrait', expW: 215.9, expH: 355.6 },
  ];

  const orientationResults = [];
  for (const cfg of configs) {
    const html = buildSyntheticVoucherHtml(1, cfg.css, cfg.expW, cfg.expH);
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const buf = await win.webContents.printToPDF({
      printBackground: true,
      landscape: cfg.landscape,
      pageSize: cfg.pageSize,
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    const outPath = path.join(outDir, `${cfg.name.replace(/\s+/g, '_')}.pdf`);
    fs.writeFileSync(outPath, buf);
    const meta = parsePdfMediaBoxAndPages(buf);
    orientationResults.push({
      config: cfg.name,
      expectedMm: `${cfg.expW} x ${cfg.expH}`,
      actualMm: `${meta.widthMm} x ${meta.heightMm}`,
      pages: meta.pages,
      orientationOk: cfg.landscape ? meta.widthMm > meta.heightMm : meta.heightMm > meta.widthMm,
      file: outPath,
    });
  }

  // 2. Benchmark 1, 50, 100, 430 student sheets in real Electron Chromium
  const perfResults = [];
  const pdfCache = new Map();
  for (const n of [1, 50, 100, 430]) {
    const html = buildSyntheticVoucherHtml(n, 'A4 landscape', 297, 210);
    const tLoad0 = Date.now();
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const tLoad1 = Date.now();
    const buf = await win.webContents.printToPDF({
      printBackground: true,
      landscape: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    const tPdf1 = Date.now();
    pdfCache.set(n, buf);
    const tWarm0 = Date.now();
    const cachedBuf = pdfCache.get(n);
    const tWarm1 = Date.now();
    const meta = parsePdfMediaBoxAndPages(cachedBuf);
    perfResults.push({
      students: n,
      pages: meta.pages,
      domLoadMs: tLoad1 - tLoad0,
      coldPdfMs: tPdf1 - tLoad1,
      totalColdMs: tPdf1 - tLoad0,
      cachedReuseMs: tWarm1 - tWarm0,
      bytes: cachedBuf.length,
    });
  }

  console.log('=== ELECTRON PRINT ORIENTATION & DIMENSIONS ===');
  console.table(orientationResults);
  console.log('=== ELECTRON COLD & CACHED PDF BENCHMARK ===');
  console.table(perfResults);
  app.quit();
});
