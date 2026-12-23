// Mette l'icona e le informazioni di versione nell'exe di RoomCurve (senza firma digitale).
const path = require('path');
module.exports = async ctx => {
  // Mac: firma "ad-hoc" (gratuita, senza certificato Apple). Senza nessuna firma i Mac con chip Apple dicono che l'app è danneggiata.
  if (ctx.electronPlatformName === 'darwin') {
    const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
    require('child_process').execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    console.log('  • firma ad-hoc applicata a ' + path.basename(app));
    return;
  }
  if (ctx.electronPlatformName !== 'win32') return;
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  try {
    const m = require('rcedit');
    const rcedit = m.rcedit || m.default || m;
    await rcedit(exe, {
      icon: path.join(__dirname, 'icon.ico'),
      'version-string': { ProductName: 'RoomCurve', FileDescription: 'RoomCurve - correzione audio', CompanyName: 'RoomCurve', LegalCopyright: '' },
      'file-version': ctx.packager.appInfo.version.split('-')[0],   // Windows vuole solo numeri: 3.17.0-beta.1 → 3.17.0
      'product-version': ctx.packager.appInfo.version.split('-')[0]
    });
    console.log('  • icona applicata a ' + path.basename(exe));
  } catch (e) {
    console.log('  • icona non applicata (' + e.message + '): il programma funziona lo stesso');
  }
};
