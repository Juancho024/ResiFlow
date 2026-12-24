import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';

export type ModoExportacionPdf = 'GUARDAR' | 'COMPARTIR';

export interface ResultadoExportacionPdf {
    ok: boolean;
    cancelado?: boolean;
    nombreFinal: string;
    uri?: string;
    mensaje?: string;
}

export const sanitizarNombreArchivo = (nombre: string, fallback = 'Documento_ResiFlow'): string => {
    const sinExtension = String(nombre || '')
        .trim()
        .replace(/\.(pdf|jpg|jpeg|png)$/i, '');
    const limpio = sinExtension
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return limpio || fallback;
};

export const sanitizarNombrePdf = sanitizarNombreArchivo;

export async function exportarHtmlAPdf(
    html: string,
    nombrePersonalizado: string,
    modo: ModoExportacionPdf = 'GUARDAR'
): Promise<ResultadoExportacionPdf> {
    const nombreBase = sanitizarNombreArchivo(nombrePersonalizado);
    const nombreFinal = `${nombreBase}.pdf`;

    // 1. WEB / ELECTRON: abre vista de impresión usando el nombre personalizado en <title>
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const ventana = window.open('', '_blank', 'width=1024,height=780');
        if (!ventana) {
            return {
                ok: false,
                nombreFinal,
                mensaje: 'Tu navegador bloqueó la ventana emergente. Permite pop-ups para descargar el PDF.',
            };
        }
        ventana.document.open();
        ventana.document.write(html);
        ventana.document.close();
        ventana.document.title = nombreBase;

        const esperarImagenesEImprimir = () => {
            const imgs = Array.from(ventana.document.images || []);
            if (imgs.length === 0) {
                ventana.focus();
                ventana.print();
                return;
            }
            let terminadas = 0;
            let yaImprimio = false;
            const disparar = () => {
                if (yaImprimio) return;
                yaImprimio = true;
                ventana.focus();
                ventana.print();
            };
            const check = () => {
                terminadas += 1;
                if (terminadas >= imgs.length) disparar();
            };
            imgs.forEach((img) => {
                if (img.complete) check();
                else {
                    img.onload = check;
                    img.onerror = check;
                }
            });
            setTimeout(disparar, 4500);
        };

        setTimeout(esperarImagenesEImprimir, 350);
        return { ok: true, nombreFinal, mensaje: 'Vista de impresión / Guardar como PDF lista' };
    }

    // 2. MÓVIL: genera el PDF temporal desde el HTML
    const { uri: tempUri } = await Print.printToFileAsync({ html });

    // 3. ANDROID + GUARDAR: abre el selector nativo de carpetas (SAF) y guarda con tu nombre
    if (Platform.OS === 'android' && modo === 'GUARDAR') {
        try {
            const permisos = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
            if (!permisos.granted) {
                await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
                return {
                    ok: false,
                    cancelado: true,
                    nombreFinal,
                    mensaje: 'Guardado cancelado. No se seleccionó ninguna carpeta.',
                };
            }

            const base64 = await FileSystem.readAsStringAsync(tempUri, {
                encoding: FileSystem.EncodingType.Base64,
            });

            const archivoDestinoUri = await FileSystem.StorageAccessFramework.createFileAsync(
                permisos.directoryUri,
                nombreBase,
                'application/pdf'
            );

            await FileSystem.writeAsStringAsync(archivoDestinoUri, base64, {
                encoding: FileSystem.EncodingType.Base64,
            });

            await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});

            return {
                ok: true,
                nombreFinal,
                uri: archivoDestinoUri,
                mensaje: `PDF "${nombreFinal}" guardado en la carpeta elegida.`,
            };
        } catch (err) {
            await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
            throw err;
        }
    }

    // 4. COMPARTIR (Android/iOS) o GUARDAR EN ARCHIVOS (iOS) con nombre personalizado
    const carpetaCache = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    let uriConNombre = tempUri;

    if (carpetaCache) {
        uriConNombre = `${carpetaCache}${nombreFinal}`;
        await FileSystem.deleteAsync(uriConNombre, { idempotent: true }).catch(() => {});
        await FileSystem.copyAsync({ from: tempUri, to: uriConNombre });
        await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
    }

    const puedeCompartir = await Sharing.isAvailableAsync();
    if (puedeCompartir) {
        await Sharing.shareAsync(uriConNombre, {
            mimeType: 'application/pdf',
            dialogTitle: `Exportar ${nombreFinal}`,
            UTI: 'com.adobe.pdf',
        });
    } else {
        await Print.printAsync({ html });
    }

    return {
        ok: true,
        nombreFinal,
        uri: uriConNombre,
        mensaje: `PDF "${nombreFinal}" generado correctamente.`,
    };
}

export async function exportarArchivoImagen(
    sourceUri: string,
    nombrePersonalizado: string,
    formato: 'jpg' | 'png' = 'jpg',
    modo: ModoExportacionPdf = 'GUARDAR'
): Promise<ResultadoExportacionPdf> {
    const ext = formato === 'png' ? 'png' : 'jpg';
    const mimeType = formato === 'png' ? 'image/png' : 'image/jpeg';
    const uti = formato === 'png' ? 'public.png' : 'public.jpeg';
    const nombreBase = sanitizarNombreArchivo(nombrePersonalizado, 'Informe_ResiFlow');
    const nombreFinal = `${nombreBase}.${ext}`;

    // 1. WEB / ELECTRON: descarga directa sin ventanas emergentes
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const link = document.createElement('a');
        link.href = sourceUri;
        link.download = nombreFinal;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return {
            ok: true,
            nombreFinal,
            mensaje: `Imagen "${nombreFinal}" descargada correctamente.`,
        };
    }

    // 2. ANDROID + GUARDAR: abre selector nativo de carpetas (SAF) y guarda el JPG/PNG real
    if (Platform.OS === 'android' && modo === 'GUARDAR') {
        try {
            const permisos = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
            if (!permisos.granted) {
                await FileSystem.deleteAsync(sourceUri, { idempotent: true }).catch(() => {});
                return {
                    ok: false,
                    cancelado: true,
                    nombreFinal,
                    mensaje: 'Guardado cancelado. No se seleccionó ninguna carpeta.',
                };
            }

            const base64 = await FileSystem.readAsStringAsync(sourceUri, {
                encoding: FileSystem.EncodingType.Base64,
            });

            const archivoDestinoUri = await FileSystem.StorageAccessFramework.createFileAsync(
                permisos.directoryUri,
                nombreBase,
                mimeType
            );

            await FileSystem.writeAsStringAsync(archivoDestinoUri, base64, {
                encoding: FileSystem.EncodingType.Base64,
            });

            await FileSystem.deleteAsync(sourceUri, { idempotent: true }).catch(() => {});

            return {
                ok: true,
                nombreFinal,
                uri: archivoDestinoUri,
                mensaje: `Imagen "${nombreFinal}" guardada en la carpeta elegida.`,
            };
        } catch (err) {
            await FileSystem.deleteAsync(sourceUri, { idempotent: true }).catch(() => {});
            throw err;
        }
    }

    // 3. COMPARTIR (Android/iOS) o GUARDAR EN iOS con nombre personalizado
    const carpetaCache = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    let uriConNombre = sourceUri;

    if (carpetaCache && sourceUri !== `${carpetaCache}${nombreFinal}`) {
        uriConNombre = `${carpetaCache}${nombreFinal}`;
        await FileSystem.deleteAsync(uriConNombre, { idempotent: true }).catch(() => {});
        await FileSystem.copyAsync({ from: sourceUri, to: uriConNombre });
        await FileSystem.deleteAsync(sourceUri, { idempotent: true }).catch(() => {});
    }

    const puedeCompartir = await Sharing.isAvailableAsync();
    if (puedeCompartir) {
        await Sharing.shareAsync(uriConNombre, {
            mimeType,
            dialogTitle: `Exportar ${nombreFinal}`,
            UTI: uti,
        });
    }

    return {
        ok: true,
        nombreFinal,
        uri: uriConNombre,
        mensaje: `Imagen "${nombreFinal}" generada correctamente.`,
    };
}