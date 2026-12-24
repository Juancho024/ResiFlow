import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    ScrollView,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Platform,
    Modal,
    Image,
    ActivityIndicator,
    Switch,
    useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, Ionicons } from '@expo/vector-icons';
import { ResiAlert, SessionStore, UserSession } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { captureRef } from 'react-native-view-shot';
import {
    exportarHtmlAPdf,
    exportarArchivoImagen,
    ModoExportacionPdf,
    sanitizarNombreArchivo,
} from '../../utils/pdfSaver';

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;

interface FilaContabilidad {
    apto: string;
    propietario: string;
    cuotaMensual: number;
    descripcion: string;
    montoPagar: number;
    balance: number;
    tieneCuotaPersonalizada?: boolean;
}

interface MesContable {
    id?: number;
    mesAnio: string;
    estado?: 'BORRADOR' | 'PUBLICADO';
    montoFinalRecibos?: number;
    facturasUris?: Array<string | null>;
    filas: FilaContabilidad[];
}

interface LecturaGasItem {
    id?: number;
    apto: string;
    responsable: string;
    pagador: string;
    ant: number;
    act: string;
    estado: string;
    fecha?: string;
    modificado?: boolean;
}

const resolverUrlImagen = (ruta: string | null | undefined): string | null => {
    if (!ruta || !ruta.trim()) return null;
    const limpia = ruta.trim();
    if (limpia.startsWith('http://') || limpia.startsWith('https://') || limpia.startsWith('data:image')) {
        return limpia;
    }
    if (limpia.startsWith('/')) {
        return `${MEDIA_BASE}${limpia}`;
    }
    return `data:image/jpeg;base64,${limpia}`;
};

const extraerBase64Nuevo = (uri: string | null): string | null => {
    if (!uri) return null;
    if (uri.startsWith('http://') || uri.startsWith('https://') || uri.startsWith('/uploads/')) {
        return null;
    }
    const partes = uri.split(',');
    return partes.length > 1 ? partes[1] : uri;
};

const escapeHtml = (valor: any): string =>
    String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

const formatRD = (num: number): string =>
    `RD$ ${Number(num || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function FacturacionScreen() {
    const router = useRouter();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isDesktop = width >= 900;
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const { colors, darkMode } = useAppTheme();

    const [vistaActiva, setVistaActiva] = useState<'CONTABILIDAD' | 'GAS'>('CONTABILIDAD');
    const [cargando, setCargando] = useState(false);
    const [guardandoModal, setGuardandoModal] = useState(false);
    const [enviandoGasApto, setEnviandoGasApto] = useState<string | null>(null);

    const [busquedaMes, setBusquedaMes] = useState('');
    const [mesesDisponibles, setMesesDisponibles] = useState<string[]>([]);
    const [historialMeses, setHistorialMeses] = useState<MesContable[]>([]);

    const [modalVisible, setModalVisible] = useState(false);
    const [modoModal, setModoModal] = useState<'REGISTRAR' | 'ACTUALIZAR' | 'PUBLICAR_BORRADOR'>('REGISTRAR');
    const [registroEditandoId, setRegistroEditandoId] = useState<number | undefined>(undefined);
    const [dropdownAbierto, setDropdownAbierto] = useState(false);

    const [cuotaDelMes, setCuotaDelMes] = useState('');
    const [montoCuota, setMontoCuota] = useState('');
    const [checkAgua, setCheckAgua] = useState(false);
    const [checkMant, setCheckMant] = useState(false);
    const [checkLuz, setCheckLuz] = useState(false);
    const [checkOtros, setCheckOtros] = useState(false);
    const [textoOtros, setTextoOtros] = useState('');
    const [montoFinal, setMontoFinal] = useState('');
    const [facturasUris, setFacturasUris] = useState<Array<string | null>>([null, null, null, null]);

    const [precioM3, setPrecioM3] = useState('137.20');
    const [mensajeGasEnviado, setMensajeGasEnviado] = useState<string | null>(null);
    const [lecturasGas, setLecturasGas] = useState<LecturaGasItem[]>([]);

    // Modal Exportación Unificada (PDF e Imagen JPG)
    const [modalExportVisible, setModalExportVisible] = useState(false);
    const [formatoExport, setFormatoExport] = useState<'PDF' | 'JPG'>('PDF');
    const [nombreExport, setNombreExport] = useState('');
    const [exportIncluirAnexos, setExportIncluirAnexos] = useState(true);
    const [exportandoArchivo, setExportandoArchivo] = useState(false);
    const reportImageRef = useRef<View>(null);

    useEffect(() => {
        const currentSession = SessionStore.getSession();
        if (currentSession) {
            setSession(currentSession);
        }
        void cargarTodoDesdeAPI();
    }, []);

    const cargarTodoDesdeAPI = async () => {
        setCargando(true);
        const headers = SessionStore.getAuthHeaders();
        try {
            const [resMeses, resProp, resFin, resGas] = await Promise.all([
                fetch(`${API_BASE}/mescuotas?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/propietarios?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/registro-financiero?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/registro-gas?idResidencial=${idResidencial}`, { headers }).catch(() => null),
            ]);

            if (
                (resMeses && SessionStore.handleUnauthorized(resMeses.status, router)) ||
                (resProp && SessionStore.handleUnauthorized(resProp.status, router)) ||
                (resFin && SessionStore.handleUnauthorized(resFin.status, router)) ||
                (resGas && SessionStore.handleUnauthorized(resGas.status, router))
            ) {
                return;
            }

            if (resMeses?.ok) {
                const dataMeses = await resMeses.json();
                setMesesDisponibles(dataMeses.map((m: any) => m.mesAnio || m));
            }

            let listaProps: any[] = [];
            if (resProp?.ok) {
                const dataProp = await resProp.json();
                listaProps = dataProp.map((p: any) => ({
                    ...p,
                    apto: p.apto || p.numApto || 'S/N',
                    propietario: String(p.nombre || p.nombrePropietario || 'Propietario').replace(/\s+/g, ' ').trim(),
                    cuotaBase: parseFloat(p.cuotaBase ?? 0) || 0,
                    balance: parseFloat(p.balance ?? p.saldoPendiente ?? 0),
                    estado: p.estado,
                }));
            }

            if (resFin?.ok && listaProps.length > 0) {
                const dataFin = await resFin.json();

                const registrosOrdenados = dataFin.slice().sort((a: any, b: any) => a.id - b.id);
                const sumaFuturosPorApto = new Map<string, number>();

                const mesesMapeados: MesContable[] = registrosOrdenados.reverse().map((reg: any) => {
                    const cuota = parseFloat(reg.cuotaMensual ?? 0);
                    const montoPagarReg = parseFloat(reg.montoPagar ?? cuota);
                    const estadoReg = String(reg.estado || 'PUBLICADO').toUpperCase() === 'BORRADOR'
                        ? 'BORRADOR'
                        : 'PUBLICADO';

                    const filas: FilaContabilidad[] = listaProps.map((p) => {
                        const tieneCustom = p.cuotaBase > 0;
                        const cuotaUnidad = tieneCustom ? p.cuotaBase : montoPagarReg;
                        const acumuladoFuturo = sumaFuturosPorApto.get(p.apto) || 0;
                        const balanceHistorico = p.balance + acumuladoFuturo;

                        if (estadoReg === 'PUBLICADO') {
                            sumaFuturosPorApto.set(p.apto, acumuladoFuturo + cuotaUnidad);
                        }

                        return {
                            apto: p.apto,
                            propietario: p.propietario,
                            cuotaMensual: tieneCustom ? p.cuotaBase : cuota,
                            descripcion: reg.descripcion,
                            montoPagar: cuotaUnidad,
                            balance: balanceHistorico,
                            tieneCuotaPersonalizada: tieneCustom,
                        };
                    });

                    return {
                        id: reg.id,
                        mesAnio: (reg.mesCuota || 'octubre-2026').toLowerCase(),
                        estado: estadoReg,
                        montoFinalRecibos: montoPagarReg,
                        facturasUris: [
                            resolverUrlImagen(reg.img1Url ?? reg.img1),
                            resolverUrlImagen(reg.img2Url ?? reg.img2),
                            resolverUrlImagen(reg.img3Url ?? reg.img3),
                            resolverUrlImagen(reg.img4Url ?? reg.img4),
                        ],
                        filas,
                    };
                });

                setHistorialMeses(mesesMapeados);
            }

            if (resGas?.ok && listaProps.length > 0) {
                const dataGas = await resGas.json();
                const mapeoGas: LecturaGasItem[] = listaProps.map((lp) => {
                    const registrosApto = dataGas.filter(
                        (rg: any) => (rg.apto || '').toUpperCase() === lp.apto.toUpperCase()
                    );
                    const ultimo = registrosApto[registrosApto.length - 1];

                    if (ultimo) {
                        return {
                            id: ultimo.id,
                            apto: lp.apto,
                            responsable: lp.propietario,
                            pagador: 'PROPIETARIO',
                            ant: parseFloat(ultimo.balanceAnterior ?? ultimo.balanceanterior ?? 0),
                            act: String(parseFloat(ultimo.balanceNuevo ?? ultimo.balancenuevo ?? 0)),
                            estado: (ultimo.estado || 'PENDIENTE').toUpperCase(),
                            fecha: ultimo.fecha,
                            modificado: false,
                        };
                    }

                    return {
                        id: undefined,
                        apto: lp.apto,
                        responsable: lp.propietario,
                        pagador: 'PROPIETARIO',
                        ant: 0,
                        act: '0',
                        estado: 'N/A',
                        modificado: false,
                    };
                });
                setLecturasGas(mapeoGas);
            }
        } catch (error) {
            ResiAlert.error('Error de Sincronización', 'No se pudieron cargar los registros contables.');
        } finally {
            setCargando(false);
        }
    };

    const borradorPendiente = historialMeses.find((m) => m.estado === 'BORRADOR') || null;
    const textoBusquedaLimpio = busquedaMes.trim().toLowerCase();
    const tieneMesEscrito = textoBusquedaLimpio.length > 0;
    const mesActualObj = tieneMesEscrito
        ? historialMeses.find((m) => m.mesAnio.toLowerCase().includes(textoBusquedaLimpio)) || historialMeses[0]
        : historialMeses[0];

    const metricasMesActual = (() => {
        if (!mesActualObj || !mesActualObj.filas) {
            return { totalRecibido: 0, totalPendiente: 0, unidadesAlDia: 0, totalUnidades: 0, anexosValidos: [] as string[] };
        }
        let totalRecibido = 0;
        let totalPendiente = 0;
        let unidadesAlDia = 0;
        mesActualObj.filas.forEach((r) => {
            if (r.balance >= 0) {
                totalRecibido += r.montoPagar;
                unidadesAlDia += 1;
            } else {
                totalPendiente += Math.abs(r.balance);
            }
        });
        const anexosValidos = (mesActualObj.facturasUris || []).filter((u): u is string => Boolean(u));
        return {
            totalRecibido,
            totalPendiente,
            unidadesAlDia,
            totalUnidades: mesActualObj.filas.length,
            anexosValidos,
        };
    })();

    const abrirModalConMesExistente = (existente: MesContable, modo: 'ACTUALIZAR' | 'PUBLICAR_BORRADOR') => {
        const primeraFila = existente.filas[0];
        const desc = primeraFila?.descripcion || '';
        const descLower = desc.toLowerCase();
        const esDescBorrador = descLower.includes('borrador generado');
        const partesExtras = esDescBorrador
            ? []
            : desc
                .split(',')
                .map((s) => s.trim())
                .filter(
                    (s) =>
                        s &&
                        !s.toLowerCase().includes('agua') &&
                        !s.toLowerCase().includes('luz') &&
                        !s.toLowerCase().includes('mantenimiento')
                );

        setModoModal(modo);
        setRegistroEditandoId(existente.id);
        setCuotaDelMes(existente.mesAnio);
        setMontoCuota(existente.montoFinalRecibos ? String(existente.montoFinalRecibos) : primeraFila ? String(primeraFila.cuotaMensual) : '');
        setCheckAgua(!esDescBorrador && descLower.includes('agua'));
        setCheckMant(!esDescBorrador && descLower.includes('mantenimiento'));
        setCheckLuz(!esDescBorrador && descLower.includes('luz'));
        setCheckOtros(partesExtras.length > 0);
        setTextoOtros(partesExtras.join(', '));
        setMontoFinal(
            existente.montoFinalRecibos
                ? String(existente.montoFinalRecibos)
                : primeraFila
                    ? String(primeraFila.montoPagar)
                    : ''
        );
        setFacturasUris(existente.facturasUris || [null, null, null, null]);
        setDropdownAbierto(false);
        setModalVisible(true);
    };

    const handleAccionPrincipal = () => {
        setDropdownAbierto(false);
        if (!tieneMesEscrito) {
            setModoModal('REGISTRAR');
            setRegistroEditandoId(undefined);
            setCuotaDelMes('');
            setMontoCuota('');
            setCheckAgua(false);
            setCheckMant(false);
            setCheckLuz(false);
            setCheckOtros(false);
            setTextoOtros('');
            setMontoFinal('');
            setFacturasUris([null, null, null, null]);
            setModalVisible(true);
        } else {
            const existente = historialMeses.find(
                (m) =>
                    m.mesAnio.toLowerCase() === textoBusquedaLimpio ||
                    m.mesAnio.toLowerCase().includes(textoBusquedaLimpio)
            );
            if (existente) {
                abrirModalConMesExistente(
                    existente,
                    existente.estado === 'BORRADOR' ? 'PUBLICAR_BORRADOR' : 'ACTUALIZAR'
                );
            } else {
                setModoModal('REGISTRAR');
                setRegistroEditandoId(undefined);
                setCuotaDelMes(textoBusquedaLimpio);
                setModalVisible(true);
            }
        }
    };

    const seleccionarArchivosFacturas = async () => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/png, image/jpeg';
            input.multiple = true;
            input.onchange = (e: any) => {
                const files = Array.from(e.target?.files || []).slice(0, 4) as File[];
                files.forEach((file, idx) => {
                    const reader = new FileReader();
                    reader.onload = () => {
                        setFacturasUris((prev) => {
                            const copia = [...prev];
                            const slotLibre = copia.findIndex((x) => x === null);
                            const pos = slotLibre !== -1 ? slotLibre : idx;
                            if (pos < 4) copia[pos] = reader.result as string;
                            return copia;
                        });
                    };
                    reader.readAsDataURL(file);
                });
                ResiAlert.toast('Facturas adjuntadas al periodo contable', 'INFO');
            };
            input.click();
        } else {
            try {
                const { status: existingStatus } = await ImagePicker.getMediaLibraryPermissionsAsync();
                let finalStatus = existingStatus;
                if (existingStatus !== 'granted') {
                    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
                    finalStatus = status;
                }
                if (finalStatus !== 'granted') {
                    ResiAlert.warning('Permiso Requerido', 'Necesitamos acceso a tus fotos para adjuntar facturas.');
                    return;
                }

                const result = await ImagePicker.launchImageLibraryAsync({
                    mediaTypes: ['images'],
                    allowsMultipleSelection: true,
                    quality: 0.7,
                    base64: true,
                });

                if (!result.canceled && result.assets) {
                    const nuevasUris = result.assets.slice(0, 4).map((asset) =>
                        asset.base64 ? `data:image/jpeg;base64,${asset.base64}` : asset.uri
                    );

                    setFacturasUris((prev) => {
                        const copia = [...prev];
                        nuevasUris.forEach((uri) => {
                            const slotLibre = copia.findIndex((x) => x === null);
                            if (slotLibre !== -1) copia[slotLibre] = uri;
                        });
                        return copia;
                    });
                    ResiAlert.toast('Facturas adjuntadas correctamente', 'SUCCESS');
                }
            } catch (err) {
                console.error('Error abriendo galería:', err);
                ResiAlert.error('Error', 'No se pudo abrir la galería de imágenes.');
            }
        }
    };

    const eliminarImagenFactura = (indice: number) => {
        setFacturasUris((prev) => prev.map((img, i) => (i === indice ? null : img)));
    };

    const enviarCobroGasPropietario = async (itemGas: LecturaGasItem, idx: number, totalCobro: number) => {
        setEnviandoGasApto(itemGas.apto);
        const lecturaNuevaNum = parseFloat(itemGas.act) || itemGas.ant;
        const fechaHoy = new Date().toISOString().split('T')[0];

        const payloadGas = {
            idResidencial,
            fecha: fechaHoy,
            apto: itemGas.apto,
            balanceanterior: itemGas.ant,
            balancenuevo: lecturaNuevaNum,
            totalapagar: parseFloat(totalCobro.toFixed(2)),
            estado: 'PENDIENTE',
        };

        try {
            const url = itemGas.id ? `${API_BASE}/registro-gas/${itemGas.id}` : `${API_BASE}/registro-gas`;
            const response = await fetch(url, {
                method: itemGas.id ? 'PUT' : 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payloadGas),
            });
            if (SessionStore.handleUnauthorized(response.status, router)) return;

            if (response.ok) {
                const guardado = await response.json();
                setLecturasGas((prev) =>
                    prev.map((item, i) =>
                        i === idx
                            ? { ...item, id: guardado.id ?? item.id, estado: 'PENDIENTE', modificado: false }
                            : item
                    )
                );
                setMensajeGasEnviado(`✓ Cobro de gas enviado para ${itemGas.responsable} (${itemGas.apto})`);
                ResiAlert.toast(
                    `Recibo de Gas GLP (RD$ ${totalCobro.toFixed(2)}) enviado a Apto ${itemGas.apto}`,
                    'SUCCESS'
                );
            } else {
                const errData = await response.json().catch(() => null);
                ResiAlert.error('Error', errData?.message || `No se pudo guardar la lectura para ${itemGas.apto}.`);
            }
        } catch (error) {
            ResiAlert.error('Fallo', 'Problema al enviar gas.');
        } finally {
            setEnviandoGasApto(null);
            setTimeout(() => setMensajeGasEnviado(null), 4000);
        }
    };

    const guardarRegistroModal = async () => {
        if (!cuotaDelMes && !textoBusquedaLimpio) {
            ResiAlert.warning('Periodo Requerido', 'Selecciona un mes disponible.');
            return;
        }

        const mesObjetivo = (cuotaDelMes || textoBusquedaLimpio).trim().toLowerCase();
        const cuotaNum = parseFloat(montoCuota) || 858.0;
        const finalNum = parseFloat(montoFinal) || cuotaNum;

        const conceptos: string[] = [];
        if (checkAgua) conceptos.push('Se pago el agua');
        if (checkLuz) conceptos.push('Se pago la luz');
        if (checkMant) conceptos.push('Se pago mantenimiento');
        if (checkOtros && textoOtros.trim()) conceptos.push(textoOtros.trim());
        const descripcionFinal = conceptos.length > 0 ? conceptos.join(', ') : 'Cuota mensual registrada';

        const payloadFinanciero = {
            idResidencial,
            mesCuota: mesObjetivo,
            cuotaMensual: cuotaNum,
            descripcion: descripcionFinal,
            montoPagar: finalNum,
            img1: extraerBase64Nuevo(facturasUris[0]),
            img2: extraerBase64Nuevo(facturasUris[1]),
            img3: extraerBase64Nuevo(facturasUris[2]),
            img4: extraerBase64Nuevo(facturasUris[3]),
        };

        setGuardandoModal(true);
        try {
            const esPublicarBorrador = modoModal === 'PUBLICAR_BORRADOR' && registroEditandoId !== undefined;
            const esPut = modoModal === 'ACTUALIZAR' && registroEditandoId !== undefined;

            const url = esPublicarBorrador
                ? `${API_BASE}/registro-financiero/${registroEditandoId}/publicar`
                : esPut
                    ? `${API_BASE}/registro-financiero/${registroEditandoId}`
                    : `${API_BASE}/registro-financiero`;

            const response = await fetch(url, {
                method: esPut ? 'PUT' : 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payloadFinanciero),
            });
            if (SessionStore.handleUnauthorized(response.status, router)) return;

            if (response.ok) {
                await cargarTodoDesdeAPI();
                setModalVisible(false);
                ResiAlert.success(
                    esPublicarBorrador ? 'Borrador Publicado' : esPut ? 'Actualizado' : 'Emitida',
                    esPublicarBorrador
                        ? `La cuota de ${mesObjetivo.toUpperCase()} fue publicada, aplicada a los balances y notificada a los propietarios.`
                        : `Registro de ${mesObjetivo.toUpperCase()} procesado.`
                );
            } else {
                const errData = await response.json().catch(() => null);
                ResiAlert.error('Error', errData?.message || 'El servidor rechazó el registro.');
            }
        } catch (error) {
            ResiAlert.error('Error de Conexión', 'Fallo de red al guardar.');
        } finally {
            setGuardandoModal(false);
        }
    };

    const abrirModalExportacion = (formatoInicial: 'PDF' | 'JPG') => {
        if (!mesActualObj || !mesActualObj.filas || mesActualObj.filas.length === 0) {
            ResiAlert.warning('Sin Datos', 'No hay registros contables cargados para exportar.');
            return;
        }
        const sugerido = sanitizarNombreArchivo(
            `Informe_Financiero_${mesActualObj.mesAnio.toUpperCase()}`,
            'Informe_Financiero_ResiFlow'
        );
        setFormatoExport(formatoInicial);
        setNombreExport(sugerido);
        setExportIncluirAnexos(true);
        setModalExportVisible(true);
    };

    // PDF con el mismo lenguaje visual profesional que finanzas.tsx
    const construirHTMLInforme = (incluirAnexos: boolean) => {
        if (!mesActualObj || !mesActualObj.filas) return '';

        const nombreRes = session?.torre || `Residencial #${idResidencial}`;
        const mesLabel = mesActualObj.mesAnio.toUpperCase();
        const fechaHoy = new Date().toLocaleString('es-DO', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
        const tituloArchivo = sanitizarNombreArchivo(nombreExport, `Informe_Financiero_${mesLabel}`);

        const filasHTML = mesActualObj.filas
            .map((r, idx) => {
                const esAlDia = r.balance >= 0;
                const claseZebra = idx % 2 !== 0 ? 'class="zebra"' : '';
                return `
                    <tr ${claseZebra}>
                        <td><strong>${escapeHtml(r.apto)}</strong></td>
                        <td>${escapeHtml(r.propietario)}</td>
                        <td>
                            <span class="pill ${esAlDia ? 'pill-ok' : 'pill-err'}">
                                ${esAlDia ? 'AL DÍA' : 'PENDIENTE'}
                            </span>
                        </td>
                        <td class="num-plain">${escapeHtml(formatRD(r.cuotaMensual))}${r.tieneCuotaPersonalizada ? ' *' : ''}</td>
                        <td>${escapeHtml(r.descripcion || '')}</td>
                        <td class="num-plain">${escapeHtml(formatRD(r.montoPagar))}</td>
                        <td class="num ${esAlDia ? 'st-ok' : 'st-err'}">
                            ${r.balance >= 0 ? '+' : ''}${escapeHtml(formatRD(r.balance))}
                        </td>
                    </tr>`;
            })
            .join('');

        const anexosHTML =
            incluirAnexos && metricasMesActual.anexosValidos.length > 0
                ? `
                <section class="anexos-section">
                    <div class="owner-banner">
                        <div>
                            <h2>Anexos y Soportes de Facturas (${metricasMesActual.anexosValidos.length})</h2>
                            <p>Comprobantes de gastos correspondientes al período ${escapeHtml(mesLabel)}</p>
                        </div>
                        <div class="owner-total">${escapeHtml(mesLabel)}</div>
                    </div>
                    ${metricasMesActual.anexosValidos
                    .map(
                        (uri, idx) => `
                            <div class="voucher-card">
                                <div class="voucher-card-head">
                                    <div>
                                        <div class="vc-title">Anexo de Factura #${idx + 1}</div>
                                        <div class="vc-meta">${escapeHtml(nombreRes)} • Período ${escapeHtml(mesLabel)}</div>
                                    </div>
                                    <span class="pill pill-mant">SOPORTE</span>
                                </div>
                                <div class="img-box">
                                    <img src="${escapeHtml(uri)}" alt="Anexo ${idx + 1}" />
                                </div>
                            </div>`
                    )
                    .join('')}
                </section>`
                : '';

        return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(tituloArchivo)}</title>
<style>
    * { box-sizing: border-box; }
    body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        color: #0F172A;
        background: #FFFFFF;
        margin: 0;
        padding: 24px;
        font-size: 12px;
        line-height: 1.45;
    }
    .doc-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        border-bottom: 3px solid #1E1B4B;
        padding-bottom: 14px;
        margin-bottom: 18px;
        gap: 16px;
    }
    .doc-brand { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #4F46E5; text-transform: uppercase; }
    .doc-title { font-size: 22px; font-weight: 900; margin: 4px 0 4px 0; color: #0F172A; }
    .doc-sub { font-size: 12px; color: #475569; margin: 0; }
    .doc-meta-box {
        background: #F8FAFC;
        border: 1px solid #E2E8F0;
        border-radius: 10px;
        padding: 10px 14px;
        min-width: 230px;
        font-size: 11px;
    }
    .doc-meta-box div { margin-bottom: 3px; }
    .kpi-grid {
        display: flex;
        gap: 10px;
        margin-bottom: 20px;
        flex-wrap: wrap;
    }
    .kpi {
        flex: 1;
        min-width: 130px;
        background: #F8FAFC;
        border: 1px solid #E2E8F0;
        border-top: 3px solid #4F46E5;
        border-radius: 10px;
        padding: 10px 12px;
    }
    .kpi.total { border-top-color: #059669; background: #ECFDF5; }
    .kpi.extra { border-top-color: #0F766E; }
    .kpi.danger { border-top-color: #DC2626; background: #FEF2F2; }
    .kpi-lbl { font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; }
    .kpi-val { font-size: 15px; font-weight: 900; color: #0F172A; margin-top: 3px; }
    .kpi.danger .kpi-val { color: #B91C1C; }
    .owner-banner {
        display: flex;
        justify-content: space-between;
        align-items: center;
        background: #1E1B4B;
        color: #FFFFFF;
        padding: 12px 16px;
        border-radius: 10px;
        margin-bottom: 10px;
        break-after: avoid;
        page-break-after: avoid;
    }
    .owner-banner h2 { margin: 0; font-size: 15px; font-weight: 800; }
    .owner-banner p { margin: 3px 0 0 0; font-size: 11px; color: #CBD5E1; }
    .owner-total { font-size: 15px; font-weight: 900; color: #6EE7B7; white-space: nowrap; }
    table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 16px;
        font-size: 11px;
    }
    th {
        background: #F1F5F9;
        color: #334155;
        text-align: left;
        padding: 8px;
        font-weight: 800;
        border-bottom: 2px solid #CBD5E1;
    }
    td {
        padding: 7px 8px;
        border-bottom: 1px solid #E2E8F0;
        vertical-align: top;
    }
    tr.zebra td { background: #F8FAFC; }
    td.num { text-align: right; font-weight: 800; white-space: nowrap; }
    td.num-plain { text-align: right; font-weight: 600; white-space: nowrap; color: #334155; }
    .pill {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 6px;
        font-size: 9.5px;
        font-weight: 800;
        text-transform: uppercase;
    }
    .pill-mant { background: #E0E7FF; color: #3730A3; }
    .pill-ok { background: #DCFCE7; color: #166534; }
    .pill-err { background: #FEE2E2; color: #991B1B; }
    .st-ok { color: #059669; }
    .st-err { color: #DC2626; }
    .anexos-section { margin-top: 22px; }
    .voucher-card {
        border: 1px solid #CBD5E1;
        border-radius: 12px;
        padding: 12px 14px;
        margin-bottom: 14px;
        background: #FFFFFF;
        break-inside: avoid;
        page-break-inside: avoid;
    }
    .voucher-card-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 1px solid #E2E8F0;
        padding-bottom: 8px;
        margin-bottom: 8px;
        gap: 10px;
    }
    .vc-title { font-size: 13px; font-weight: 800; color: #0F172A; }
    .vc-meta { font-size: 10.5px; color: #64748B; margin-top: 2px; }
    .img-box {
        text-align: center;
        background: #F8FAFC;
        border: 1px dashed #CBD5E1;
        border-radius: 8px;
        padding: 8px;
    }
    .img-box img {
        max-width: 100%;
        max-height: 440px;
        object-fit: contain;
        border-radius: 6px;
    }
    .footer-note {
        margin-top: 22px;
        padding-top: 10px;
        border-top: 1px solid #E2E8F0;
        text-align: center;
        color: #64748B;
        font-size: 10.5px;
    }
    @media print {
        body { padding: 10px; }
        @page { margin: 12mm; }
    }
</style>
</head>
<body>
    <header class="doc-header">
        <div>
            <div class="doc-brand">ResiFlow • Control Contable y Facturación</div>
            <h1 class="doc-title">Informe Financiero — ${escapeHtml(mesLabel)}</h1>
            <p class="doc-sub">${escapeHtml(nombreRes)} • Emitido el ${escapeHtml(fechaHoy)}</p>
        </div>
        <div class="doc-meta-box">
            <div><strong>Período:</strong> ${escapeHtml(mesLabel)}</div>
            <div><strong>Estado:</strong> ${escapeHtml(mesActualObj.estado || 'PUBLICADO')}</div>
            <div><strong>Unidades:</strong> ${metricasMesActual.totalUnidades} apartamentos</div>
            <div><strong>Cuota Base:</strong> ${escapeHtml(formatRD(mesActualObj.montoFinalRecibos || 0))}</div>
        </div>
    </header>

    <section class="kpi-grid">
        <div class="kpi total">
            <div class="kpi-lbl">Total Recibido</div>
            <div class="kpi-val">${escapeHtml(formatRD(metricasMesActual.totalRecibido))}</div>
        </div>
        <div class="kpi">
            <div class="kpi-lbl">Cuota Base General</div>
            <div class="kpi-val">${escapeHtml(formatRD(mesActualObj.montoFinalRecibos || 0))}</div>
        </div>
        <div class="kpi extra">
            <div class="kpi-lbl">Unidades Al Día</div>
            <div class="kpi-val">${metricasMesActual.unidadesAlDia} / ${metricasMesActual.totalUnidades}</div>
        </div>
        <div class="kpi danger">
            <div class="kpi-lbl">Pendiente por Cobrar</div>
            <div class="kpi-val">${escapeHtml(formatRD(metricasMesActual.totalPendiente))}</div>
        </div>
    </section>

    <section>
        <div class="owner-banner">
            <div>
                <h2>Desglose por Apartamento — ${escapeHtml(mesLabel)}</h2>
                <p>Las cuotas marcadas con (*) corresponden a cuota base personalizada por unidad</p>
            </div>
            <div class="owner-total">${metricasMesActual.totalUnidades} Unidades</div>
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width:62px;">Apto</th>
                    <th style="width:155px;">Propietario</th>
                    <th style="width:88px;">Estado</th>
                    <th style="width:100px;text-align:right;">Cuota</th>
                    <th>Descripción</th>
                    <th style="width:100px;text-align:right;">A Pagar</th>
                    <th style="width:110px;text-align:right;">Balance</th>
                </tr>
            </thead>
            <tbody>${filasHTML}</tbody>
        </table>
    </section>

    ${anexosHTML}

    <footer class="footer-note">
        Documento generado automáticamente por ResiFlow • ${escapeHtml(nombreRes)} • ${metricasMesActual.totalUnidades} unidad(es) reportada(s).
    </footer>
</body>
</html>`;
    };

    // Genera JPG de alta resolución en Web con el mismo diseño corporativo de finanzas.tsx (descarga directa)
    const generarDataUrlJpgWeb = (): string => {
        if (!mesActualObj || typeof document === 'undefined') return '';
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return '';

        const nombreRes = session?.torre || `Residencial #${idResidencial}`;
        const mesLabel = mesActualObj.mesAnio.toUpperCase();
        const fechaHoy = new Date().toLocaleString('es-DO', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });

        const W = 1280;
        const PAD = 44;
        const CONTENT_W = W - PAD * 2;
        const COL_W = [82, 220, 128, 145, 315, 145, 157]; // suma = 1192 = CONTENT_W

        const wrapLines = (text: string, maxW: number): string[] => {
            const words = String(text || '').split(' ');
            const lines: string[] = [];
            let current = '';
            for (const word of words) {
                const test = current ? `${current} ${word}` : word;
                if (ctx.measureText(test).width > maxW && current) {
                    lines.push(current);
                    current = word;
                } else {
                    current = test;
                }
            }
            if (current) lines.push(current);
            return lines.length > 0 ? lines : [''];
        };

        ctx.font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        const rowHeights = mesActualObj.filas.map((f) => {
            const lines = wrapLines(f.descripcion || '', COL_W[4] - 20);
            return Math.max(46, lines.length * 20 + 20);
        });

        const totalRowsH = rowHeights.reduce((a, b) => a + b, 0);
        const H = 370 + totalRowsH + 74;

        canvas.width = W;
        canvas.height = H;

        // Fondo blanco limpio
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, W, H);

        // Helper rectángulo redondeado
        const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + r);
            ctx.lineTo(x + w, y + h - r);
            ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            ctx.lineTo(x + r, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - r);
            ctx.lineTo(x, y + r);
            ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.closePath();
        };

        // Header corporativo
        ctx.textAlign = 'left';
        ctx.fillStyle = '#4F46E5';
        ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText('RESIFLOW • CONTROL CONTABLE Y FACTURACIÓN', PAD, 56);

        ctx.fillStyle = '#0F172A';
        ctx.font = '900 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(`Informe Financiero — ${mesLabel}`, PAD, 92);

        ctx.fillStyle = '#475569';
        ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(`${nombreRes} • Emitido el ${fechaHoy}`, PAD, 118);

        // Caja de metadatos derecha
        roundRect(W - PAD - 290, 38, 290, 84, 10);
        ctx.fillStyle = '#F8FAFC';
        ctx.fill();
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(`Período: ${mesLabel}`, W - PAD - 274, 62);
        ctx.fillText(`Estado: ${mesActualObj.estado || 'PUBLICADO'}`, W - PAD - 274, 83);
        ctx.fillText(`Unidades: ${metricasMesActual.totalUnidades} apartamentos`, W - PAD - 274, 104);

        // Línea separadora #1E1B4B
        ctx.fillStyle = '#1E1B4B';
        ctx.fillRect(PAD, 138, CONTENT_W, 3);

        // 4 KPI Cards
        const kpis = [
            { lbl: 'TOTAL RECIBIDO', val: formatRD(metricasMesActual.totalRecibido), top: '#059669', bg: '#ECFDF5', valColor: '#065F46' },
            { lbl: 'CUOTA BASE GENERAL', val: formatRD(mesActualObj.montoFinalRecibos || 0), top: '#4F46E5', bg: '#F8FAFC', valColor: '#0F172A' },
            { lbl: 'UNIDADES AL DÍA', val: `${metricasMesActual.unidadesAlDia} / ${metricasMesActual.totalUnidades}`, top: '#0F766E', bg: '#F8FAFC', valColor: '#0F172A' },
            { lbl: 'PENDIENTE POR COBRAR', val: formatRD(metricasMesActual.totalPendiente), top: '#DC2626', bg: '#FEF2F2', valColor: '#B91C1C' },
        ];
        const kpiGap = 14;
        const kpiW = (CONTENT_W - kpiGap * 3) / 4;
        kpis.forEach((k, i) => {
            const x = PAD + i * (kpiW + kpiGap);
            const y = 160;
            roundRect(x, y, kpiW, 82, 10);
            ctx.fillStyle = k.bg;
            ctx.fill();
            ctx.strokeStyle = '#E2E8F0';
            ctx.stroke();
            ctx.fillStyle = k.top;
            ctx.fillRect(x + 1, y, kpiW - 2, 4);

            ctx.textAlign = 'left';
            ctx.fillStyle = '#64748B';
            ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(k.lbl, x + 16, y + 30);

            ctx.fillStyle = k.valColor;
            ctx.font = '900 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(k.val, x + 16, y + 62);
        });

        // Banner tabla (#1E1B4B)
        let y = 262;
        roundRect(PAD, y, CONTENT_W, 54, 10);
        ctx.fillStyle = '#1E1B4B';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.font = '800 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(`Desglose por Apartamento — ${mesLabel}`, PAD + 18, y + 26);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText('Las cuotas con (*) tienen cuota base personalizada por unidad', PAD + 18, y + 44);
        ctx.fillStyle = '#6EE7B7';
        ctx.textAlign = 'right';
        ctx.font = '900 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(`${metricasMesActual.totalUnidades} Unidades`, W - PAD - 18, y + 34);

        // Encabezados de tabla
        y += 64;
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(PAD, y, CONTENT_W, 38);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(PAD, y + 36, CONTENT_W, 2);

        const headers = ['APTO', 'PROPIETARIO', 'ESTADO', 'CUOTA', 'DESCRIPCIÓN', 'A PAGAR', 'BALANCE'];
        const aligns: CanvasTextAlign[] = ['left', 'left', 'center', 'right', 'left', 'right', 'right'];
        ctx.fillStyle = '#334155';
        ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        let cx = PAD;
        headers.forEach((h, i) => {
            ctx.textAlign = aligns[i];
            const tx = aligns[i] === 'center' ? cx + COL_W[i] / 2 : aligns[i] === 'right' ? cx + COL_W[i] - 12 : cx + 12;
            ctx.fillText(h, tx, y + 24);
            cx += COL_W[i];
        });
        y += 38;

        // Filas
        mesActualObj.filas.forEach((f, idx) => {
            const rh = rowHeights[idx];
            if (idx % 2 === 1) {
                ctx.fillStyle = '#F8FAFC';
                ctx.fillRect(PAD, y, CONTENT_W, rh);
            }
            ctx.fillStyle = '#E2E8F0';
            ctx.fillRect(PAD, y + rh - 1, CONTENT_W, 1);

            const midY = y + rh / 2 + 5;
            const esAlDia = f.balance >= 0;
            let fx = PAD;

            // Apto
            ctx.textAlign = 'left';
            ctx.fillStyle = '#0F172A';
            ctx.font = '800 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(f.apto, fx + 12, midY);
            fx += COL_W[0];

            // Propietario
            ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(f.propietario.slice(0, 24), fx + 12, midY);
            fx += COL_W[1];

            // Estado pill
            roundRect(fx + 16, y + rh / 2 - 12, COL_W[2] - 32, 24, 6);
            ctx.fillStyle = esAlDia ? '#DCFCE7' : '#FEE2E2';
            ctx.fill();
            ctx.fillStyle = esAlDia ? '#166534' : '#991B1B';
            ctx.textAlign = 'center';
            ctx.font = '800 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(esAlDia ? 'AL DÍA' : 'PENDIENTE', fx + COL_W[2] / 2, y + rh / 2 + 4);
            fx += COL_W[2];

            // Cuota
            ctx.textAlign = 'right';
            ctx.fillStyle = '#334155';
            ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(`${formatRD(f.cuotaMensual)}${f.tieneCuotaPersonalizada ? ' *' : ''}`, fx + COL_W[3] - 12, midY);
            fx += COL_W[3];

            // Descripción
            ctx.textAlign = 'left';
            ctx.fillStyle = '#475569';
            ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            const lines = wrapLines(f.descripcion || '', COL_W[4] - 20);
            lines.forEach((ln, li) => {
                ctx.fillText(ln, fx + 10, y + 24 + li * 20);
            });
            fx += COL_W[4];

            // A Pagar
            ctx.textAlign = 'right';
            ctx.fillStyle = '#0F172A';
            ctx.font = '700 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(formatRD(f.montoPagar), fx + COL_W[5] - 12, midY);
            fx += COL_W[5];

            // Balance
            ctx.fillStyle = esAlDia ? '#059669' : '#DC2626';
            ctx.font = '800 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
            ctx.fillText(`${esAlDia ? '+' : ''}${formatRD(f.balance)}`, fx + COL_W[6] - 12, midY);

            y += rh;
        });

        // Footer
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(PAD, y + 18, CONTENT_W, 1);
        ctx.fillStyle = '#64748B';
        ctx.textAlign = 'center';
        ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
        ctx.fillText(`Documento generado automáticamente por ResiFlow • ${nombreRes}`, W / 2, y + 44);

        return canvas.toDataURL('image/jpeg', 0.96);
    };

    const ejecutarExportacion = async (modo: ModoExportacionPdf = 'GUARDAR') => {
        if (!mesActualObj || !mesActualObj.filas) {
            ResiAlert.warning('Sin Datos', 'No hay registros cargados.');
            return;
        }

        const nombreElegido =
            nombreExport.trim() || `Informe_Financiero_${mesActualObj.mesAnio.toUpperCase()}`;

        setExportandoArchivo(true);
        try {
            if (formatoExport === 'PDF') {
                const html = construirHTMLInforme(exportIncluirAnexos);
                const resultado = await exportarHtmlAPdf(html, nombreElegido, modo);

                if (resultado.cancelado) {
                    ResiAlert.toast(resultado.mensaje || 'Guardado cancelado', 'INFO');
                    return;
                }
                if (!resultado.ok) {
                    ResiAlert.warning('Atención', resultado.mensaje || 'No se pudo completar la exportación.');
                    return;
                }

                setModalExportVisible(false);
                if (Platform.OS === 'android' && modo === 'GUARDAR') {
                    ResiAlert.success(
                        'PDF Guardado',
                        `El archivo "${resultado.nombreFinal}" se guardó en la carpeta que seleccionaste.`
                    );
                } else {
                    ResiAlert.toast(resultado.mensaje || `PDF "${resultado.nombreFinal}" listo`, 'SUCCESS');
                }
            } else {
                // Exportar IMAGEN JPG real
                let uriImagen = '';
                if (Platform.OS === 'web') {
                    uriImagen = generarDataUrlJpgWeb();
                } else {
                    if (!reportImageRef.current) {
                        ResiAlert.error('Vista No Lista', 'Espera un momento a que cargue la vista previa de la imagen.');
                        return;
                    }
                    uriImagen = await captureRef(reportImageRef, {
                        format: 'jpg',
                        quality: 0.95,
                        result: 'tmpfile',
                    });
                }

                if (!uriImagen) {
                    ResiAlert.error('Error', 'No se pudo renderizar la imagen del informe.');
                    return;
                }

                const resultado = await exportarArchivoImagen(uriImagen, nombreElegido, 'jpg', modo);

                if (resultado.cancelado) {
                    ResiAlert.toast(resultado.mensaje || 'Guardado cancelado', 'INFO');
                    return;
                }
                if (!resultado.ok) {
                    ResiAlert.warning('Atención', resultado.mensaje || 'No se pudo guardar la imagen.');
                    return;
                }

                setModalExportVisible(false);
                if (Platform.OS === 'android' && modo === 'GUARDAR') {
                    ResiAlert.success(
                        'Imagen JPG Guardada',
                        `La imagen "${resultado.nombreFinal}" se guardó en la carpeta que seleccionaste.`
                    );
                } else {
                    ResiAlert.toast(resultado.mensaje || `Imagen "${resultado.nombreFinal}" lista`, 'SUCCESS');
                }
            }
        } catch (error) {
            console.error('Error exportando informe:', error);
            ResiAlert.error(
                'Error al Exportar',
                'No se pudo generar o guardar el archivo. Verifica los permisos e intenta nuevamente.'
            );
        } finally {
            setExportandoArchivo(false);
        }
    };

    const bottomSafeModal = Platform.OS === 'android' ? Math.max(insets.bottom + 20, 44) : Math.max(insets.bottom, 20);
    const esPeriodoBorrador = mesActualObj?.estado === 'BORRADOR';
    const nombreResidencialHeader = session?.torre || `Residencial #${idResidencial}`;

    return (
        <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>
            <Text style={[styles.sectionHeader, { color: colors.subText }]}>CONTROL CONTABLE Y FACTURACIÓN MENSUAL</Text>
            <View style={styles.topHeaderBar}>
                <View style={[styles.switchTabsRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TouchableOpacity
                        style={[styles.switchTabBtn, vistaActiva === 'CONTABILIDAD' && { backgroundColor: colors.primary }]}
                        onPress={() => setVistaActiva('CONTABILIDAD')}
                    >
                        <Feather name="layers" size={14} color={vistaActiva === 'CONTABILIDAD' ? '#FFFFFF' : colors.subText} />
                        <Text style={[styles.switchTabText, { color: vistaActiva === 'CONTABILIDAD' ? '#FFFFFF' : colors.subText }]}>
                            Mantenimiento
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.switchTabBtn, vistaActiva === 'GAS' && { backgroundColor: colors.primary }]}
                        onPress={() => setVistaActiva('GAS')}
                    >
                        <Feather name="activity" size={14} color={vistaActiva === 'GAS' ? '#FFFFFF' : colors.subText} />
                        <Text style={[styles.switchTabText, { color: vistaActiva === 'GAS' ? '#FFFFFF' : colors.subText }]}>
                            Gas GLP (m³)
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>

            {cargando ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    <Text style={{ color: colors.subText, marginTop: 10, fontSize: 13 }}>
                        Sincronizando registros financieros...
                    </Text>
                </View>
            ) : vistaActiva === 'CONTABILIDAD' ? (
                <View style={{ gap: 18 }}>
                    {/* BANNER DE BORRADOR AUTOMÁTICO PENDIENTE DE PUBLICAR */}
                    {borradorPendiente && (
                        <View style={[styles.draftBanner, { backgroundColor: colors.warningBg, borderColor: colors.warning }]}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                <Feather name="file-text" size={20} color={colors.warning} />
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 13, fontWeight: '900', color: colors.warning }}>
                                        BORRADOR AUTOMÁTICO LISTO ({borradorPendiente.mesAnio.toUpperCase()})
                                    </Text>
                                    <Text style={{ fontSize: 11, color: colors.text, marginTop: 2 }}>
                                        Aún no se ha aplicado a los balances. Revisa los montos, adjunta las facturas y confirma para publicar.
                                    </Text>
                                </View>
                            </View>
                            <TouchableOpacity
                                style={[styles.publishDraftBtn, { backgroundColor: colors.warning }]}
                                onPress={() => abrirModalConMesExistente(borradorPendiente, 'PUBLICAR_BORRADOR')}
                            >
                                <Feather name="check-circle" size={14} color="#FFFFFF" />
                                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>
                                    Revisar y Publicar
                                </Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    <View style={[styles.controlCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={[styles.controlsRow, isDesktop && styles.controlsRowDesktop]}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.inputLabel, { color: colors.text }]}>Periodo Contable (Mes-Año)</Text>
                                <View style={[styles.searchBarContainer, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <TextInput
                                        style={[styles.searchInputDirect, { color: colors.text }]}
                                        value={busquedaMes}
                                        onChangeText={setBusquedaMes}
                                        placeholder="Escribe un mes-año..."
                                        placeholderTextColor={colors.subText}
                                    />
                                    {tieneMesEscrito && (
                                        <TouchableOpacity onPress={() => setBusquedaMes('')}>
                                            <Feather name="x-circle" size={16} color={colors.subText} />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>

                            <View style={styles.actionButtonsGroup}>
                                <TouchableOpacity
                                    style={[
                                        styles.btnPrimaryBlue,
                                        { backgroundColor: esPeriodoBorrador && tieneMesEscrito ? colors.warning : colors.primary },
                                    ]}
                                    onPress={handleAccionPrincipal}
                                >
                                    <Feather name={tieneMesEscrito ? 'refresh-cw' : 'plus-circle'} size={15} color="#FFFFFF" />
                                    <Text style={styles.btnPrimaryText}>
                                        {tieneMesEscrito ? (esPeriodoBorrador ? 'Publicar' : 'Actualizar') : 'Registrar'}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.btnSecondarySoft, { backgroundColor: '#E8F5E9', borderColor: '#C8E6C9' }]}
                                    onPress={() => abrirModalExportacion('JPG')}
                                >
                                    <Feather name="image" size={15} color="#2E7D32" />
                                    <Text style={[styles.btnSecondaryText, { color: '#2E7D32' }]}>IMG</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.btnSecondarySoft, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }]}
                                    onPress={() => abrirModalExportacion('PDF')}
                                >
                                    <Feather name="download" size={15} color={colors.primary} />
                                    <Text style={[styles.btnSecondaryText, { color: colors.primary }]}>PDF</Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        <View style={styles.monthPillsRow}>
                            {historialMeses.map((m) => {
                                const activo = tieneMesEscrito && m.mesAnio.toLowerCase() === mesActualObj?.mesAnio.toLowerCase();
                                const esDraft = m.estado === 'BORRADOR';
                                return (
                                    <TouchableOpacity
                                        key={m.id ?? m.mesAnio}
                                        style={[
                                            styles.monthChip,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            esDraft && { backgroundColor: colors.warningBg, borderColor: colors.warning },
                                            activo && { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                                        ]}
                                        onPress={() =>
                                            setBusquedaMes(busquedaMes.toLowerCase() === m.mesAnio.toLowerCase() ? '' : m.mesAnio)
                                        }
                                    >
                                        <Text
                                            style={[
                                                styles.monthChipText,
                                                { color: esDraft ? colors.warning : colors.subText },
                                                activo && { color: colors.primary, fontWeight: '800' },
                                            ]}
                                        >
                                            {esDraft ? '📝 ' : ''}{m.mesAnio.toUpperCase()}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </View>

                    {mesActualObj && (
                        <View style={[styles.tableCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <View style={styles.tableCardTopHeader}>
                                <View>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <Text style={[styles.cardTitle, { color: colors.text }]}>
                                            Mes: {mesActualObj.mesAnio.toUpperCase()}
                                        </Text>
                                        {esPeriodoBorrador && (
                                            <View style={[styles.badgeInfo, { backgroundColor: colors.warningBg }]}>
                                                <Text style={[styles.badgeInfoText, { color: colors.warning }]}>BORRADOR</Text>
                                            </View>
                                        )}
                                    </View>
                                    <Text style={[styles.cardSubtitle, { color: colors.subText }]}>
                                        Desglose de cuotas (respeta cuotas base personalizadas) y balance por apartamento
                                    </Text>
                                </View>
                                <View style={[styles.badgeInfo, { backgroundColor: colors.primarySoft }]}>
                                    <Text style={[styles.badgeInfoText, { color: colors.primary }]}>
                                        {mesActualObj.filas.length} Unidades
                                    </Text>
                                </View>
                            </View>

                            <View style={[styles.tableHeaderRow, { backgroundColor: colors.inputBg }]}>
                                <Text style={[styles.thText, { flex: 0.6, color: colors.subText }]}>APTO</Text>
                                <Text style={[styles.thText, { flex: 1.1, textAlign: 'right', color: colors.subText }]}>CUOTA</Text>
                                <Text style={[styles.thText, { flex: 1.4, paddingLeft: 10, color: colors.subText }]}>DESCRIPCION</Text>
                                <Text style={[styles.thText, { flex: 1.1, textAlign: 'right', color: colors.subText }]}>PAGAR</Text>
                                <Text style={[styles.thText, { flex: 1.4, textAlign: 'right', color: colors.subText }]}>BALANCE</Text>
                            </View>

                            {mesActualObj.filas.map((f, idx) => {
                                const esNegativo = f.balance < 0;
                                return (
                                    <View
                                        key={f.apto}
                                        style={[
                                            styles.tableDataRow,
                                            { borderBottomColor: colors.inputBg },
                                            idx % 2 === 1 && { backgroundColor: darkMode ? colors.inputBg : '#F8FAFC' },
                                        ]}
                                    >
                                        <View style={{ flex: 0.6 }}>
                                            <View style={[styles.aptoBadge, { backgroundColor: colors.primarySoft }]}>
                                                <Text style={[styles.aptoBadgeText, { color: colors.primary }]}>{f.apto}</Text>
                                            </View>
                                        </View>
                                        <Text
                                            style={[
                                                styles.tdRight,
                                                { flex: 1.1, color: f.tieneCuotaPersonalizada ? colors.primary : colors.text },
                                            ]}
                                            numberOfLines={1}
                                        >
                                            RD$ {f.cuotaMensual.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                                            {f.tieneCuotaPersonalizada ? '*' : ''}
                                        </Text>
                                        <Text
                                            style={[styles.tdDesc, { flex: 1.4, paddingLeft: 10, color: colors.subText }]}
                                            numberOfLines={1}
                                            ellipsizeMode="tail"
                                        >
                                            {f.descripcion}
                                        </Text>
                                        <Text style={[styles.tdRight, { flex: 1.1, color: colors.text }]} numberOfLines={1}>
                                            RD$ {f.montoPagar.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                                        </Text>
                                        <Text
                                            numberOfLines={1}
                                            style={[styles.tdRightBold, { flex: 1.4, color: esNegativo ? colors.danger : colors.success }]}
                                        >
                                            {f.balance >= 0 ? '+' : ''}RD${' '}
                                            {f.balance.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                                        </Text>
                                    </View>
                                );
                            })}
                        </View>
                    )}
                </View>
            ) : (
                <View style={[styles.tableCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    {mensajeGasEnviado ? (
                        <View style={[styles.successBanner, { backgroundColor: colors.successBg, borderColor: colors.success }]}>
                            <Text style={[styles.successText, { color: colors.success }]}>{mensajeGasEnviado}</Text>
                        </View>
                    ) : null}

                    <View style={styles.tableCardTopHeader}>
                        <View style={{ flex: 1, minWidth: 180 }}>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>Control de Gas GLP (m³)</Text>
                            <Text style={[styles.cardSubtitle, { color: colors.subText }]}>
                                Actualiza la lectura y presiona "+" para enviar cobro
                            </Text>
                        </View>
                        <View style={[styles.gasPriceBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <Text style={[styles.gasPriceLabel, { color: colors.text }]}>Precio m³ (RD$):</Text>
                            <TextInput
                                style={[
                                    styles.gasPriceInput,
                                    { backgroundColor: colors.card, borderColor: colors.border, color: colors.text },
                                ]}
                                value={precioM3}
                                onChangeText={setPrecioM3}
                                keyboardType="decimal-pad"
                                selectTextOnFocus
                            />
                        </View>
                    </View>

                    <View style={[styles.tableHeaderRow, { backgroundColor: colors.inputBg }]}>
                        <Text style={[styles.thText, { flex: 0.55, color: colors.subText }]} numberOfLines={1}>APTO</Text>
                        <Text style={[styles.thText, { flex: 1.05, color: colors.subText }]} numberOfLines={1}>RESP.</Text>
                        <Text style={[styles.thText, { flex: 0.6, textAlign: 'center', color: colors.subText }]} numberOfLines={1}>ANT</Text>
                        <Text style={[styles.thText, { flex: 0.95, textAlign: 'center', color: colors.subText }]} numberOfLines={1}>ACT</Text>
                        <Text style={[styles.thText, { flex: 0.65, textAlign: 'right', color: colors.subText }]} numberOfLines={1}>CONS.</Text>
                        <Text style={[styles.thText, { flex: 0.85, textAlign: 'right', color: colors.subText }]} numberOfLines={1}>TOTAL</Text>
                        <Text style={[styles.thText, { flex: 0.65, textAlign: 'center', color: colors.subText }]} numberOfLines={1}>ENVIAR</Text>
                    </View>

                    {lecturasGas.map((g, idx) => {
                        const consumo = Math.max(0, (parseFloat(g.act) || 0) - g.ant);
                        const total = consumo * (parseFloat(precioM3) || 0);
                        const estaEnviando = enviandoGasApto === g.apto;

                        return (
                            <View
                                key={g.apto}
                                style={[
                                    styles.tableDataRow,
                                    { borderBottomColor: colors.inputBg },
                                    idx % 2 === 1 && { backgroundColor: darkMode ? colors.inputBg : '#F8FAFC' },
                                ]}
                            >
                                <View style={{ flex: 0.55 }}>
                                    <View style={[styles.aptoBadge, { backgroundColor: colors.primarySoft }]}>
                                        <Text style={[styles.aptoBadgeText, { color: colors.primary }]}>{g.apto}</Text>
                                    </View>
                                </View>
                                <View style={{ flex: 1.05 }}>
                                    <Text style={[styles.tdNameText, { color: colors.text }]} numberOfLines={1}>
                                        {g.responsable}
                                    </Text>
                                    <Text style={[styles.tdSubRole, { color: colors.subText }]} numberOfLines={1}>
                                        {g.pagador}
                                    </Text>
                                </View>
                                <Text style={[styles.tdCenter, { flex: 0.6, color: colors.text }]} numberOfLines={1}>
                                    {g.ant.toFixed(0)}
                                </Text>
                                <View style={{ flex: 0.95, alignItems: 'center' }}>
                                    <TextInput
                                        style={[
                                            styles.gasRowInput,
                                            { backgroundColor: colors.card, borderColor: colors.border, color: colors.text },
                                            g.modificado && { borderColor: colors.primary, backgroundColor: colors.primarySoft },
                                        ]}
                                        value={g.act}
                                        keyboardType="decimal-pad"
                                        selectTextOnFocus
                                        onChangeText={(v) =>
                                            setLecturasGas((prev) =>
                                                prev.map((item, i) => (i === idx ? { ...item, act: v, modificado: true } : item))
                                            )
                                        }
                                    />
                                </View>
                                <Text style={[styles.tdRight, { flex: 0.65, color: colors.text }]} numberOfLines={1}>
                                    {consumo.toFixed(1)}
                                </Text>
                                <Text style={[styles.tdRightBold, { flex: 0.85, color: colors.text }]} numberOfLines={1}>
                                    {total.toLocaleString('en-US', { minimumFractionDigits: 0 })}
                                </Text>
                                <View style={{ flex: 0.65, alignItems: 'center' }}>
                                    <TouchableOpacity
                                        style={[
                                            styles.sendGasBtn,
                                            { backgroundColor: colors.success },
                                            g.modificado && { backgroundColor: colors.primary },
                                        ]}
                                        disabled={estaEnviando}
                                        onPress={() => void enviarCobroGasPropietario(g, idx, total)}
                                    >
                                        {estaEnviando ? (
                                            <ActivityIndicator size="small" color="#FFFFFF" />
                                        ) : (
                                            <Feather name="plus" size={15} color="#FFFFFF" />
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </View>
                        );
                    })}
                </View>
            )}

            {/* ========================================================================
                MODAL EXPORTACIÓN PROFESIONAL (PDF O IMAGEN JPG REAL CON NOMBRE Y CARPETA)
               ======================================================================== */}
            {modalExportVisible && mesActualObj && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setModalExportVisible(false)}
                >
                    <View
                        style={[
                            styles.modalBackdrop,
                            {
                                backgroundColor: darkMode ? 'rgba(0,0,0,0.75)' : 'rgba(15, 23, 42, 0.6)',
                                paddingBottom: bottomSafeModal,
                            },
                        ]}
                    >
                        <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, maxWidth: 560 }]}>
                            <View style={styles.modalHeaderRow}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                                    <View
                                        style={[
                                            styles.iconSoftBlue,
                                            { backgroundColor: formatoExport === 'JPG' ? '#DCFCE7' : colors.primarySoft },
                                        ]}
                                    >
                                        <Feather
                                            name={formatoExport === 'JPG' ? 'image' : 'file-text'}
                                            size={18}
                                            color={formatoExport === 'JPG' ? '#15803D' : colors.primary}
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            Exportar Informe ({mesActualObj.mesAnio.toUpperCase()})
                                        </Text>
                                        <Text style={[styles.modalSubtitle, { color: colors.subText }]}>
                                            Elige formato, personaliza el nombre y guarda en tu carpeta favorita.
                                        </Text>
                                    </View>
                                </View>
                                <TouchableOpacity onPress={() => setModalExportVisible(false)}>
                                    <Feather name="x" size={20} color={colors.subText} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }}>
                                {/* Selector de Formato */}
                                <Text style={[styles.inputLabel, { color: colors.text }]}>1. Formato de exportación</Text>
                                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                                    <TouchableOpacity
                                        style={[
                                            styles.exportFormatBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            formatoExport === 'PDF' && { backgroundColor: '#1E293B', borderColor: '#1E293B' },
                                        ]}
                                        onPress={() => setFormatoExport('PDF')}
                                    >
                                        <Feather name="file-text" size={14} color={formatoExport === 'PDF' ? '#FFFFFF' : colors.subText} />
                                        <Text style={[styles.exportFormatTxt, { color: formatoExport === 'PDF' ? '#FFFFFF' : colors.text }]}>
                                            Documento PDF
                                        </Text>
                                    </TouchableOpacity>

                                    <TouchableOpacity
                                        style={[
                                            styles.exportFormatBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            formatoExport === 'JPG' && { backgroundColor: '#15803D', borderColor: '#15803D' },
                                        ]}
                                        onPress={() => setFormatoExport('JPG')}
                                    >
                                        <Feather name="image" size={14} color={formatoExport === 'JPG' ? '#FFFFFF' : colors.subText} />
                                        <Text style={[styles.exportFormatTxt, { color: formatoExport === 'JPG' ? '#FFFFFF' : colors.text }]}>
                                            Imagen JPG
                                        </Text>
                                    </TouchableOpacity>
                                </View>

                                {/* Nombre personalizado */}
                                <Text style={[styles.inputLabel, { color: colors.text }]}>
                                    2. Nombre del archivo {formatoExport}
                                </Text>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                                    <TextInput
                                        style={[
                                            styles.exportNameInput,
                                            {
                                                flex: 1,
                                                backgroundColor: colors.inputBg,
                                                borderColor: colors.border,
                                                color: colors.text,
                                            },
                                        ]}
                                        value={nombreExport}
                                        onChangeText={setNombreExport}
                                        placeholder="Ej: Informe_Financiero_Dic2026"
                                        placeholderTextColor={colors.subText}
                                        autoCapitalize="none"
                                    />
                                    <View style={[styles.extBadge, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.subText }}>
                                            {formatoExport === 'JPG' ? '.jpg' : '.pdf'}
                                        </Text>
                                    </View>
                                </View>

                                {/* Opciones según formato */}
                                {formatoExport === 'PDF' ? (
                                    <View style={[styles.exportSwitchRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <View style={{ flex: 1, paddingRight: 10 }}>
                                            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                                Incluir fotos de facturas anexas ({metricasMesActual.anexosValidos.length})
                                            </Text>
                                            <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2 }}>
                                                Adjunta los comprobantes de gastos al final del documento PDF.
                                            </Text>
                                        </View>
                                        <Switch
                                            value={exportIncluirAnexos}
                                            onValueChange={setExportIncluirAnexos}
                                            trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                            thumbColor="#FFFFFF"
                                        />
                                    </View>
                                ) : (
                                    <View style={{ marginBottom: 12 }}>
                                        <Text style={[styles.inputLabel, { color: colors.text }]}>
                                            Vista previa de la imagen JPG (desliza horizontalmente para revisar)
                                        </Text>
                                        <View style={[styles.jpgPreviewFrame, { borderColor: colors.border }]}>
                                            <ScrollView horizontal showsHorizontalScrollIndicator>
                                                {/* Vista exacta que se captura a JPG en alta resolución */}
                                                <View
                                                    ref={reportImageRef}
                                                    collapsable={false}
                                                    style={styles.captureSheet}
                                                >
                                                    <View style={styles.capHeader}>
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={styles.capBrand}>
                                                                RESIFLOW • CONTROL CONTABLE Y FACTURACIÓN
                                                            </Text>
                                                            <Text style={styles.capTitle}>
                                                                Informe Financiero — {mesActualObj.mesAnio.toUpperCase()}
                                                            </Text>
                                                            <Text style={styles.capSub}>
                                                                {nombreResidencialHeader} • {metricasMesActual.totalUnidades} Unidades
                                                            </Text>
                                                        </View>
                                                        <View style={styles.capMetaBox}>
                                                            <Text style={styles.capMetaLine}>Período: {mesActualObj.mesAnio.toUpperCase()}</Text>
                                                            <Text style={styles.capMetaLine}>Estado: {mesActualObj.estado || 'PUBLICADO'}</Text>
                                                            <Text style={styles.capMetaLine}>
                                                                Cuota Base: {formatRD(mesActualObj.montoFinalRecibos || 0)}
                                                            </Text>
                                                        </View>
                                                    </View>

                                                    <View style={styles.capKpiRow}>
                                                        <View style={[styles.capKpi, { borderTopColor: '#059669', backgroundColor: '#ECFDF5' }]}>
                                                            <Text style={styles.capKpiLbl}>TOTAL RECIBIDO</Text>
                                                            <Text style={[styles.capKpiVal, { color: '#065F46' }]}>
                                                                {formatRD(metricasMesActual.totalRecibido)}
                                                            </Text>
                                                        </View>
                                                        <View style={[styles.capKpi, { borderTopColor: '#4F46E5' }]}>
                                                            <Text style={styles.capKpiLbl}>CUOTA BASE</Text>
                                                            <Text style={styles.capKpiVal}>
                                                                {formatRD(mesActualObj.montoFinalRecibos || 0)}
                                                            </Text>
                                                        </View>
                                                        <View style={[styles.capKpi, { borderTopColor: '#0F766E' }]}>
                                                            <Text style={styles.capKpiLbl}>AL DÍA</Text>
                                                            <Text style={styles.capKpiVal}>
                                                                {metricasMesActual.unidadesAlDia} / {metricasMesActual.totalUnidades}
                                                            </Text>
                                                        </View>
                                                        <View style={[styles.capKpi, { borderTopColor: '#DC2626', backgroundColor: '#FEF2F2' }]}>
                                                            <Text style={styles.capKpiLbl}>PENDIENTE</Text>
                                                            <Text style={[styles.capKpiVal, { color: '#B91C1C' }]}>
                                                                {formatRD(metricasMesActual.totalPendiente)}
                                                            </Text>
                                                        </View>
                                                    </View>

                                                    <View style={styles.capBanner}>
                                                        <Text style={styles.capBannerTitle}>
                                                            Desglose por Apartamento — {mesActualObj.mesAnio.toUpperCase()}
                                                        </Text>
                                                        <Text style={styles.capBannerRight}>
                                                            {metricasMesActual.totalUnidades} Unidades
                                                        </Text>
                                                    </View>

                                                    <View style={styles.capTableHead}>
                                                        <Text style={[styles.capTh, { width: 58 }]}>APTO</Text>
                                                        <Text style={[styles.capTh, { width: 138 }]}>PROPIETARIO</Text>
                                                        <Text style={[styles.capTh, { width: 78, textAlign: 'center' }]}>ESTADO</Text>
                                                        <Text style={[styles.capTh, { width: 92, textAlign: 'right' }]}>CUOTA</Text>
                                                        <Text style={[styles.capTh, { flex: 1, paddingLeft: 8 }]}>DESCRIPCIÓN</Text>
                                                        <Text style={[styles.capTh, { width: 92, textAlign: 'right' }]}>A PAGAR</Text>
                                                        <Text style={[styles.capTh, { width: 100, textAlign: 'right' }]}>BALANCE</Text>
                                                    </View>

                                                    {mesActualObj.filas.map((f, idx) => {
                                                        const esAlDia = f.balance >= 0;
                                                        return (
                                                            <View
                                                                key={`cap_${f.apto}`}
                                                                style={[styles.capRow, idx % 2 === 1 && { backgroundColor: '#F8FAFC' }]}
                                                            >
                                                                <Text style={[styles.capTdBold, { width: 58 }]}>{f.apto}</Text>
                                                                <Text style={[styles.capTd, { width: 138 }]} numberOfLines={1}>
                                                                    {f.propietario}
                                                                </Text>
                                                                <View style={{ width: 78, alignItems: 'center' }}>
                                                                    <View
                                                                        style={[
                                                                            styles.capPill,
                                                                            { backgroundColor: esAlDia ? '#DCFCE7' : '#FEE2E2' },
                                                                        ]}
                                                                    >
                                                                        <Text
                                                                            style={[
                                                                                styles.capPillTxt,
                                                                                { color: esAlDia ? '#166534' : '#991B1B' },
                                                                            ]}
                                                                        >
                                                                            {esAlDia ? 'AL DÍA' : 'PEND.'}
                                                                        </Text>
                                                                    </View>
                                                                </View>
                                                                <Text style={[styles.capTdRight, { width: 92 }]}>
                                                                    {formatRD(f.cuotaMensual)}{f.tieneCuotaPersonalizada ? '*' : ''}
                                                                </Text>
                                                                <Text style={[styles.capTd, { flex: 1, paddingLeft: 8, color: '#475569' }]}>
                                                                    {f.descripcion || ''}
                                                                </Text>
                                                                <Text style={[styles.capTdRight, { width: 92 }]}>
                                                                    {formatRD(f.montoPagar)}
                                                                </Text>
                                                                <Text
                                                                    style={[
                                                                        styles.capTdRightBold,
                                                                        { width: 100, color: esAlDia ? '#059669' : '#DC2626' },
                                                                    ]}
                                                                >
                                                                    {esAlDia ? '+' : ''}{formatRD(f.balance)}
                                                                </Text>
                                                            </View>
                                                        );
                                                    })}

                                                    <Text style={styles.capFooter}>
                                                        Documento generado automáticamente por ResiFlow • {nombreResidencialHeader}
                                                    </Text>
                                                </View>
                                            </ScrollView>
                                        </View>
                                    </View>
                                )}

                                {/* Resumen en vivo */}
                                <View style={[styles.exportSummaryBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                                    <Text style={{ fontSize: 10.5, fontWeight: '900', color: colors.primary }}>
                                        RESUMEN DEL INFORME ({formatoExport})
                                    </Text>
                                    <Text style={{ fontSize: 13.5, fontWeight: '900', color: colors.text, marginTop: 3 }}>
                                        {metricasMesActual.totalUnidades} unidades • {metricasMesActual.unidadesAlDia} al día
                                    </Text>
                                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: colors.success, marginTop: 2 }}>
                                        Recibido: {formatRD(metricasMesActual.totalRecibido)}  •  Pendiente: {formatRD(metricasMesActual.totalPendiente)}
                                    </Text>
                                </View>
                            </ScrollView>

                            {/* Botones fijos al pie */}
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                                <TouchableOpacity
                                    style={[styles.modalCancelBtn, { backgroundColor: colors.inputBg, minWidth: 90 }]}
                                    onPress={() => setModalExportVisible(false)}
                                >
                                    <Text style={[styles.modalCancelBtnText, { color: colors.text }]}>Cancelar</Text>
                                </TouchableOpacity>

                                {Platform.OS === 'android' && (
                                    <TouchableOpacity
                                        style={[
                                            styles.modalSaveBtn,
                                            {
                                                flex: 1,
                                                minWidth: 115,
                                                backgroundColor: colors.primary,
                                                flexDirection: 'row',
                                                gap: 6,
                                            },
                                            exportandoArchivo && { opacity: 0.6 },
                                        ]}
                                        disabled={exportandoArchivo}
                                        onPress={() => void ejecutarExportacion('COMPARTIR')}
                                    >
                                        <Feather name="share-2" size={14} color="#FFFFFF" />
                                        <Text style={styles.modalSaveBtnText}>Compartir</Text>
                                    </TouchableOpacity>
                                )}

                                <TouchableOpacity
                                    style={[
                                        styles.modalSaveBtn,
                                        {
                                            flex: 1.4,
                                            minWidth: 115,
                                            backgroundColor: formatoExport === 'JPG' ? '#15803D' : '#1E293B',
                                            flexDirection: 'row',
                                            gap: 6,
                                        },
                                        exportandoArchivo && { opacity: 0.6 },
                                    ]}
                                    disabled={exportandoArchivo}
                                    onPress={() => void ejecutarExportacion('GUARDAR')}
                                >
                                    {exportandoArchivo ? (
                                        <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                        <Feather name="download" size={14} color="#FFFFFF" />
                                    )}
                                    <Text style={styles.modalSaveBtnText}>
                                        {exportandoArchivo
                                            ? 'Generando...'
                                            : Platform.OS === 'android'
                                                ? `Guardar ${formatoExport}`
                                                : `Descargar ${formatoExport}`}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {/* MODAL REGISTRAR / ACTUALIZAR / PUBLICAR BORRADOR */}
            <Modal
                visible={modalVisible}
                transparent
                statusBarTranslucent
                animationType="fade"
                onRequestClose={() => setModalVisible(false)}
            >
                <View
                    style={[
                        styles.modalBackdrop,
                        {
                            backgroundColor: darkMode ? 'rgba(0,0,0,0.7)' : 'rgba(15, 23, 42, 0.5)',
                            paddingBottom: bottomSafeModal,
                        },
                    ]}
                >
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                            <View style={styles.modalHeaderRow}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                    <View style={[styles.iconSoftBlue, { backgroundColor: modoModal === 'PUBLICAR_BORRADOR' ? colors.warningBg : colors.primarySoft }]}>
                                        <Feather
                                            name={modoModal === 'PUBLICAR_BORRADOR' ? 'send' : modoModal === 'ACTUALIZAR' ? 'edit-3' : 'file-plus'}
                                            size={18}
                                            color={modoModal === 'PUBLICAR_BORRADOR' ? colors.warning : colors.primary}
                                        />
                                    </View>
                                    <View>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            {modoModal === 'PUBLICAR_BORRADOR' ? 'Publicar Borrador Mensual' : 'Registro Financiero'}
                                        </Text>
                                        <Text style={[styles.modalSubtitle, { color: colors.subText }]}>
                                            {modoModal === 'PUBLICAR_BORRADOR'
                                                ? `Confirmando emisión de ${cuotaDelMes.toUpperCase()}`
                                                : modoModal === 'ACTUALIZAR'
                                                    ? `Actualizando: ${cuotaDelMes.toUpperCase()}`
                                                    : 'Registrar nueva cuota'}
                                        </Text>
                                    </View>
                                </View>
                                <TouchableOpacity onPress={() => setModalVisible(false)}>
                                    <Feather name="x" size={20} color={colors.subText} />
                                </TouchableOpacity>
                            </View>

                            <View style={{ zIndex: 10, position: 'relative' }}>
                                <TouchableOpacity
                                    style={[
                                        styles.modalDropdownBox,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                        dropdownAbierto && modoModal === 'REGISTRAR' && styles.modalDropdownBoxOpen,
                                    ]}
                                    onPress={() => setDropdownAbierto(!dropdownAbierto)}
                                    disabled={modoModal !== 'REGISTRAR'}
                                >
                                    <Text
                                        style={[
                                            styles.modalDropdownText,
                                            { color: colors.text },
                                            (!cuotaDelMes || modoModal !== 'REGISTRAR') && { color: colors.subText },
                                        ]}
                                    >
                                        {cuotaDelMes ? cuotaDelMes.toUpperCase() : 'Cuota del mes'}
                                    </Text>
                                    {modoModal !== 'REGISTRAR' ? (
                                        <Feather name="lock" size={14} color={colors.subText} />
                                    ) : (
                                        <Ionicons name="caret-down" size={16} color={colors.subText} />
                                    )}
                                </TouchableOpacity>
                                {dropdownAbierto && modoModal === 'REGISTRAR' && (
                                    <View style={[styles.dropdownListContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                        <ScrollView nestedScrollEnabled={true}>
                                            {mesesDisponibles.length > 0 ? (
                                                mesesDisponibles.map((mes) => (
                                                    <TouchableOpacity
                                                        key={mes}
                                                        style={[styles.dropdownOptionItem, { borderBottomColor: colors.inputBg }]}
                                                        onPress={() => {
                                                            setCuotaDelMes(mes);
                                                            setDropdownAbierto(false);
                                                        }}
                                                    >
                                                        <Text style={[styles.dropdownOptionText, { color: colors.text }]}>
                                                            {mes.toUpperCase()}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))
                                            ) : (
                                                <Text style={[styles.emptyListText, { color: colors.subText }]}>
                                                    No hay meses pendientes
                                                </Text>
                                            )}
                                        </ScrollView>
                                    </View>
                                )}
                            </View>
                            <Text style={[styles.modalHelperText, { color: colors.subText }]}>
                                {modoModal !== 'REGISTRAR' ? 'El periodo no puede ser modificado' : 'Selecciona desde la lista'}
                            </Text>

                            <View style={[styles.modalInputContainer, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                <TextInput
                                    style={[styles.modalTextInput, { color: colors.text }]}
                                    placeholder="Monto de la cuota general"
                                    placeholderTextColor={colors.subText}
                                    keyboardType="numeric"
                                    value={montoCuota}
                                    onChangeText={setMontoCuota}
                                />
                            </View>

                            <View style={styles.checkboxGrid}>
                                <TouchableOpacity style={styles.checkboxItem} onPress={() => setCheckAgua(!checkAgua)}>
                                    <View
                                        style={[
                                            styles.checkboxSquare,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            checkAgua && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                    >
                                        {checkAgua && <Feather name="check" size={13} color="#FFFFFF" />}
                                    </View>
                                    <Text style={[styles.checkboxLabel, { color: colors.text }]}>Agua</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.checkboxItem} onPress={() => setCheckMant(!checkMant)}>
                                    <View
                                        style={[
                                            styles.checkboxSquare,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            checkMant && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                    >
                                        {checkMant && <Feather name="check" size={13} color="#FFFFFF" />}
                                    </View>
                                    <Text style={[styles.checkboxLabel, { color: colors.text }]}>Mantenimiento</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.checkboxItem} onPress={() => setCheckLuz(!checkLuz)}>
                                    <View
                                        style={[
                                            styles.checkboxSquare,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            checkLuz && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                    >
                                        {checkLuz && <Feather name="check" size={13} color="#FFFFFF" />}
                                    </View>
                                    <Text style={[styles.checkboxLabel, { color: colors.text }]}>Luz</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.checkboxItem} onPress={() => setCheckOtros(!checkOtros)}>
                                    <View
                                        style={[
                                            styles.checkboxSquare,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            checkOtros && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                    >
                                        {checkOtros && <Feather name="check" size={13} color="#FFFFFF" />}
                                    </View>
                                    <Text style={[styles.checkboxLabel, { color: colors.text }]}>Otros</Text>
                                </TouchableOpacity>
                            </View>

                            {checkOtros && (
                                <View
                                    style={[
                                        styles.modalInputContainer,
                                        { marginBottom: 16, backgroundColor: colors.inputBg, borderColor: colors.border },
                                    ]}
                                >
                                    <TextInput
                                        style={[styles.modalTextInput, { color: colors.text }]}
                                        placeholder="Escribe el concepto adicional"
                                        placeholderTextColor={colors.subText}
                                        value={textoOtros}
                                        onChangeText={setTextoOtros}
                                    />
                                </View>
                            )}

                            <View style={[styles.modalInputContainer, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                <TextInput
                                    style={[styles.modalTextInput, { color: colors.text }]}
                                    placeholder="Monto final (las unidades con cuota base usan la suya)"
                                    placeholderTextColor={colors.subText}
                                    keyboardType="numeric"
                                    value={montoFinal}
                                    onChangeText={setMontoFinal}
                                />
                            </View>

                            <Text style={[styles.facturasTitle, { color: colors.text }]}>Facturas del Mes</Text>
                            <Text style={[styles.facturasSubtitle, { color: colors.subText }]}>Máx. 4 - PNG, JPEG</Text>

                            <TouchableOpacity
                                style={[styles.selectFilesBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
                                onPress={() => void seleccionarArchivosFacturas()}
                            >
                                <Feather name="image" size={16} color={colors.primary} />
                                <Text style={[styles.selectFilesBtnText, { color: colors.primary }]}>Seleccionar Archivos</Text>
                            </TouchableOpacity>

                            <View style={styles.previewSquaresRow}>
                                {facturasUris.map((uri, idx) => (
                                    <View
                                        key={idx}
                                        style={[styles.previewSquare, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                    >
                                        {uri ? (
                                            <>
                                                <Image
                                                    source={{ uri }}
                                                    style={{ width: '100%', height: '100%', borderRadius: 8 }}
                                                    resizeMode="cover"
                                                />
                                                <TouchableOpacity
                                                    style={[styles.deleteImageBtn, { backgroundColor: colors.danger }]}
                                                    onPress={() => eliminarImagenFactura(idx)}
                                                >
                                                    <Feather name="x" size={12} color="#FFFFFF" />
                                                </TouchableOpacity>
                                            </>
                                        ) : (
                                            <TouchableOpacity
                                                style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}
                                                onPress={() => void seleccionarArchivosFacturas()}
                                            >
                                                <Feather name="plus" size={18} color={colors.subText} />
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                ))}
                            </View>

                            <View style={styles.modalBottomButtonsRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.modalSaveBtn,
                                        { backgroundColor: modoModal === 'PUBLICAR_BORRADOR' ? colors.success : colors.primary },
                                        guardandoModal && { opacity: 0.7 },
                                    ]}
                                    onPress={() => void guardarRegistroModal()}
                                    disabled={guardandoModal}
                                >
                                    <Text style={styles.modalSaveBtnText}>
                                        {guardandoModal
                                            ? 'Procesando...'
                                            : modoModal === 'PUBLICAR_BORRADOR'
                                                ? 'Confirmar y Publicar'
                                                : 'Guardar Registro'}
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.modalCancelBtn, { backgroundColor: colors.inputBg }]}
                                    onPress={() => setModalVisible(false)}
                                >
                                    <Text style={[styles.modalCancelBtnText, { color: colors.text }]}>Cancelar</Text>
                                </TouchableOpacity>
                            </View>
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </ScrollView>
);
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: 14, paddingBottom: 48 },
    sectionHeader: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 8 },
    topHeaderBar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 },
    iconSoftBlue: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    switchTabsRow: { flexDirection: 'row', padding: 4, borderRadius: 12, borderWidth: 1, gap: 4 },
    switchTabBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9 },
    switchTabText: { fontSize: 11, fontWeight: '700' },
    draftBanner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1 },
    publishDraftBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
    controlCard: { borderRadius: 16, padding: 14, borderWidth: 1 },
    controlsRow: { gap: 10 },
    controlsRowDesktop: { flexDirection: 'row', alignItems: 'flex-end' },
    inputLabel: { fontSize: 11, fontWeight: '700', marginBottom: 5 },
    searchBarContainer: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, height: 38, paddingHorizontal: 10, gap: 6 },
    searchInputDirect: { flex: 1, height: '100%', fontSize: 12, paddingVertical: 0, includeFontPadding: false, outlineStyle: 'none' } as any,
    actionButtonsGroup: { flexDirection: 'row', gap: 8 },
    btnPrimaryBlue: { height: 38, paddingHorizontal: 14, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
    btnPrimaryText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
    btnSecondarySoft: { borderWidth: 1, height: 38, paddingHorizontal: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
    btnSecondaryText: { fontSize: 11, fontWeight: '700' },
    monthPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
    monthChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
    monthChipText: { fontSize: 10, fontWeight: '700' },
    tableCard: { borderRadius: 16, padding: 14, borderWidth: 1 },
    successBanner: { borderWidth: 1, padding: 8, borderRadius: 8, marginBottom: 10 },
    successText: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
    tableCardTopHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 },
    cardTitle: { fontSize: 15, fontWeight: '800' },
    cardSubtitle: { fontSize: 11, marginTop: 1 },
    badgeInfo: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
    badgeInfoText: { fontSize: 10, fontWeight: '800' },
    tableHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 6, marginBottom: 2 },
    thText: { fontSize: 8.5, fontWeight: '800', letterSpacing: 0.2 },
    tableDataRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 6, borderBottomWidth: 1, borderRadius: 6 },
    aptoBadge: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    aptoBadgeText: { fontSize: 10, fontWeight: '800' },
    tdNameText: { fontSize: 11, fontWeight: '700' },
    tdSubRole: { fontSize: 8.5, fontWeight: '700', marginTop: 1 },
    tdDesc: { fontSize: 11 },
    tdCenter: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
    tdRight: { fontSize: 11, fontWeight: '600', textAlign: 'right' },
    tdRightBold: { fontSize: 11, fontWeight: '800', textAlign: 'right' },
    gasPriceBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
    gasPriceLabel: { fontSize: 12, fontWeight: '800' },
    gasPriceInput: {
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 8,
        paddingVertical: 0,
        height: 36,
        minWidth: 74,
        fontSize: 13,
        fontWeight: '800',
        textAlign: 'center',
        textAlignVertical: 'center',
        includeFontPadding: false,
        outlineStyle: 'none',
    } as any,
    gasRowInput: {
        borderWidth: 1,
        borderRadius: 6,
        paddingHorizontal: 4,
        paddingVertical: 0,
        height: 36,
        width: 54,
        fontSize: 13,
        fontWeight: '800',
        textAlign: 'center',
        textAlignVertical: 'center',
        includeFontPadding: false,
        outlineStyle: 'none',
    } as any,
    sendGasBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 },
    modalCard: { width: '100%', maxWidth: 460, maxHeight: '90%', borderRadius: 18, padding: 18, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 20, elevation: 8 },
    modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    modalTitle: { fontSize: 16, fontWeight: '800' },
    modalSubtitle: { fontSize: 11, marginTop: 1 },
    modalDropdownBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: 10, height: 40, paddingHorizontal: 12 },
    modalDropdownBoxOpen: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
    modalDropdownText: { fontSize: 13, fontWeight: '600' },
    modalHelperText: { fontSize: 10, marginTop: 3, marginLeft: 2, marginBottom: 10 },
    dropdownListContainer: { borderWidth: 1, borderTopWidth: 0, borderBottomLeftRadius: 10, borderBottomRightRadius: 10, overflow: 'hidden', maxHeight: 160, marginBottom: 10 },
    dropdownOptionItem: { padding: 8, paddingHorizontal: 12, borderBottomWidth: 1 },
    dropdownOptionText: { fontSize: 12, fontWeight: '700' },
    emptyListText: { padding: 12, textAlign: 'center', fontSize: 11, fontStyle: 'italic' },
    modalInputContainer: { borderWidth: 1, borderRadius: 8, height: 42, justifyContent: 'center', paddingHorizontal: 12, marginBottom: 12 },
    modalTextInput: { width: '100%', height: '100%', fontSize: 13, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' } as any,
    checkboxGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, marginBottom: 12 },
    checkboxItem: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: 6 },
    checkboxSquare: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
    checkboxLabel: { fontSize: 11, fontWeight: '700' },
    facturasTitle: { fontSize: 13, fontWeight: '800' },
    facturasSubtitle: { fontSize: 10, marginTop: 1, marginBottom: 8 },
    selectFilesBtn: { borderWidth: 1, height: 36, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 10 },
    selectFilesBtnText: { fontSize: 12, fontWeight: '700' },
    previewSquaresRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
    previewSquare: { flex: 1, aspectRatio: 1, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' },
    deleteImageBtn: { position: 'absolute', top: 2, right: 2, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
    modalBottomButtonsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
    modalSaveBtn: { flex: 1, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    modalSaveBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
    modalCancelBtn: { flex: 1, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    modalCancelBtnText: { fontSize: 12.5, fontWeight: '700' },

    // Estilos del Modal de Exportación y Captura JPG
    exportFormatBtn: { flex: 1, height: 42, borderRadius: 10, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
    exportFormatTxt: { fontSize: 12.5, fontWeight: '800' },
    exportNameInput: { borderWidth: 1, borderRadius: 10, height: 42, paddingHorizontal: 12, fontSize: 13, paddingVertical: 0, includeFontPadding: false, outlineStyle: 'none' } as any,
    extBadge: { height: 42, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
    exportSwitchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 14 },
    exportSummaryBox: { borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 4 },
    jpgPreviewFrame: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: '#FFFFFF' },
    captureSheet: { width: 740, backgroundColor: '#FFFFFF', padding: 20 },
    capHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderBottomWidth: 3, borderBottomColor: '#1E1B4B', paddingBottom: 12, marginBottom: 14, gap: 12 },
    capBrand: { fontSize: 9.5, fontWeight: '800', color: '#4F46E5', letterSpacing: 0.8 },
    capTitle: { fontSize: 18, fontWeight: '900', color: '#0F172A', marginTop: 3 },
    capSub: { fontSize: 11, color: '#475569', marginTop: 2 },
    capMetaBox: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, minWidth: 185 },
    capMetaLine: { fontSize: 10, fontWeight: '700', color: '#334155', marginBottom: 2 },
    capKpiRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
    capKpi: { flex: 1, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderTopWidth: 3, borderRadius: 8, padding: 9 },
    capKpiLbl: { fontSize: 8.5, fontWeight: '800', color: '#64748B' },
    capKpiVal: { fontSize: 13, fontWeight: '900', color: '#0F172A', marginTop: 3 },
    capBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#1E1B4B', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 8 },
    capBannerTitle: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
    capBannerRight: { color: '#6EE7B7', fontSize: 12, fontWeight: '900' },
    capTableHead: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F5F9', borderBottomWidth: 2, borderBottomColor: '#CBD5E1', paddingVertical: 7, paddingHorizontal: 6 },
    capTh: { fontSize: 9.5, fontWeight: '800', color: '#334155' },
    capRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingVertical: 7, paddingHorizontal: 6 },
    capTd: { fontSize: 10.5, color: '#0F172A' },
    capTdBold: { fontSize: 10.5, fontWeight: '800', color: '#0F172A' },
    capTdRight: { fontSize: 10.5, fontWeight: '600', color: '#334155', textAlign: 'right' },
    capTdRightBold: { fontSize: 10.5, fontWeight: '800', textAlign: 'right' },
    capPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
    capPillTxt: { fontSize: 8.5, fontWeight: '800' },
    capFooter: { marginTop: 14, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0', textAlign: 'center', fontSize: 9.5, color: '#64748B' },
});