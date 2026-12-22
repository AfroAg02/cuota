// Instalador de Windows (NSIS) de la app de escritorio.
// Variables opcionales para equipos con poco espacio: CUOTA_RELEASE_DIR (dónde dejar el instalador) y
// CUOTA_ELECTRON_DIST (carpeta con Electron ya descomprimido, para no descargarlo otra vez).
const path = require('node:path');

module.exports = {
  appId: 'app.cuota.pc',
  productName: 'Cuota',
  copyright: 'Cuota',
  directories: { app: 'desktop-app', buildResources: 'build', output: process.env.CUOTA_RELEASE_DIR || 'release' },
  ...(process.env.CUOTA_ELECTRON_DIST ? { electronDist: process.env.CUOTA_ELECTRON_DIST } : {}),
  electronVersion: '39.1.1',
  asar: true,
  // Todo el código ya va empaquetado en main.js y dist/: no hace falta ninguna dependencia de node_modules.
  files: ['**/*', '!**/node_modules/**'],
  publish: null,
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'icon.png',
    // Sin firmar ni editar el .exe con las herramientas de Microsoft (necesitan permisos de enlaces simbólicos);
    // el icono y los datos del .exe se ponen en afterPack.
    signAndEditExecutable: false,
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Cuota',
    uninstallDisplayName: 'Cuota',
    deleteAppDataOnUninstall: false,
    artifactName: 'Cuota-Instalador-${version}.${ext}',
  },
  afterPack: async (context) => {
    const { rcedit } = await import('rcedit');
    const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
    const v = context.packager.appInfo.version;
    await rcedit(exe, {
      icon: path.join(context.packager.projectDir, 'build', 'icon.ico'),
      'file-version': v,
      'product-version': v,
      'version-string': { ProductName: 'Cuota', FileDescription: 'Cuota: presupuesto diario', CompanyName: 'Cuota', LegalCopyright: 'Cuota' },
    });
  },
};
