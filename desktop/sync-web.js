const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const expoDist = path.join(rootDir, 'dist');
const targetDist = path.join(__dirname, 'web-dist');

console.log('1/3 Exportando ResiFlow Web desde Expo...');
execSync('npx expo export -p web --clear', {
    cwd: rootDir,
    stdio: 'inherit',
});

if (!fs.existsSync(expoDist)) {
    console.error('Error: No se generó la carpeta dist/ en el proyecto Expo.');
    process.exit(1);
}

console.log('2/3 Sincronizando archivos hacia desktop/web-dist...');
fs.rmSync(targetDist, { recursive: true, force: true });
fs.cpSync(expoDist, targetDist, { recursive: true });

console.log('3/3 Sincronizando ícono de aplicación...');
const iconTarget = path.join(__dirname, 'icon.png');
const posiblesIconos = [
    path.join(rootDir, 'src', 'assets', 'images', 'Logo_ResiFlow.png'),
    path.join(rootDir, 'assets', 'images', 'Logo_ResiFlow.png'),
    path.join(rootDir, 'assets', 'images', 'icon.png'),
];
const encontrado = posiblesIconos.find((p) => fs.existsSync(p));
if (encontrado) {
    fs.copyFileSync(encontrado, iconTarget);
    console.log(`Ícono copiado desde ${path.relative(rootDir, encontrado)}`);
} else {
    console.warn('Aviso: No se encontró Logo_ResiFlow.png. Coloca un icon.png (mínimo 256x256) dentro de desktop/.');
}

console.log('¡Listo! Build web sincronizado en desktop/web-dist.');