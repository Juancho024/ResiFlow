import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    StyleSheet,
    Modal,
    TextInput,
    ActivityIndicator,
    Image,
    Platform,
    Switch,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, Ionicons } from '@expo/vector-icons';
import { SessionStore, ResiAlert, UserSession } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { exportarHtmlAPdf, ModoExportacionPdf, sanitizarNombrePdf } from '../../utils/pdfSaver';

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;
const ITEMS_POR_PAGINA = 6;

type TipoCuentaPago = 'MANTENIMIENTO' | 'GAS' | 'EXTRAORDINARIO';
type EstadoPago = 'PENDIENTE_VALIDACION' | 'APROBADO' | 'RECHAZADO';

interface Propietario {
    id: number;
    apto: string;
    torre?: string;
    nombre: string;
    totalAbonado?: number;
    balance: number;
}

interface Pago {
    id: number;
    idResidencial?: number;
    idPropietario: number;
    fechaPago: string;
    monto: number;
    metodoPago: string;
    concepto: string;
    comprobanteUrl?: string | null;
    tipoCuenta: TipoCuentaPago;
    idCargoUnidad?: number | null;
    grupoPago?: string | null;
    montoTransferencia?: number | null;
    estado: EstadoPago;
}

interface CargoUnidadItem {
    id: number;
    idCargo: number;
    idPropietario: number;
    apto: string;
    nombreTitular?: string;
    montoAsignado: number;
    montoPagado: number;
    estado: string;
}

interface CargoExtraordinarioItem {
    id: number;
    idResidencial: number;
    titulo: string;
    descripcion?: string;
    categoria: string;
    modoCalculo: 'DIVIDIR_TOTAL' | 'MONTO_FIJO_UNIDAD';
    montoTotal: number;
    montoPorUnidad: number;
    alcance: string;
    filtroAlcance?: string;
    responsablePago: string;
    fechaLimite?: string;
    soporteUrl?: string | null;
    estado: string;
}

interface CargoResumen {
    cargo: CargoExtraordinarioItem;
    totalUnidades: number;
    unidadesPagadas: number;
    unidadesEnRevision: number;
    totalRecaudado: number;
    unidades: CargoUnidadItem[];
}

interface SplitPartidaForm {
    uid: string;
    tipoCuenta: TipoCuentaPago;
    idCargoUnidad: number | null;
    monto: string;
    concepto: string;
}

const crearPartidaVacia = (tipoCuenta: TipoCuentaPago = 'EXTRAORDINARIO'): SplitPartidaForm => ({
    uid: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    tipoCuenta,
    idCargoUnidad: null,
    monto: '',
    concepto: '',
});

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

const determinarTorreSimple = (aptoStr: string): string => {
    const limpio = String(aptoStr || '').trim().toUpperCase();
    const match = limpio.match(/^([A-Z]+)/);
    return match && match[1] ? `Torre ${match[1]}` : 'Torre A';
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

const etiquetaTipoCuenta = (tipo: TipoCuentaPago): string => {
    if (tipo === 'EXTRAORDINARIO') return 'Servicio / Reparación';
    if (tipo === 'GAS') return 'Gas GLP';
    return 'Mantenimiento';
};

export default function FinanzasScreen() {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const { colors, darkMode } = useAppTheme();

    const [cargando, setCargando] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [pagos, setPagos] = useState<Pago[]>([]);
    const [propietarios, setPropietarios] = useState<Propietario[]>([]);
    const [cargosResumen, setCargosResumen] = useState<CargoResumen[]>([]);
    const [filtroEstado, setFiltroEstado] = useState<'PENDIENTES' | 'HISTORIAL' | 'CARGOS'>('PENDIENTES');

    // Búsqueda y Paginación
    const [busqueda, setBusqueda] = useState('');
    const [paginaActual, setPaginaActual] = useState(1);

    // Modal Pago Manual / Edición / Cobro de Servicio
    const [modalVisible, setModalVisible] = useState(false);
    const [pagoEditando, setPagoEditando] = useState<Pago | null>(null);
    const [formPropId, setFormPropId] = useState<number | null>(null);
    const [formTipoCuenta, setFormTipoCuenta] = useState<TipoCuentaPago>('MANTENIMIENTO');
    const [formCargoUnidadId, setFormCargoUnidadId] = useState<number | null>(null);
    const [formMonto, setFormMonto] = useState('');
    const [formMetodo, setFormMetodo] = useState<string>('EFECTIVO');
    const [formConcepto, setFormConcepto] = useState('');
    const [formEstado, setFormEstado] = useState<EstadoPago>('APROBADO');
    const [formVoucher, setFormVoucher] = useState<string | null>(null);
    const [soloReclasificar, setSoloReclasificar] = useState(true);
    const [dropdownAbierto, setDropdownAbierto] = useState(false);

    // FASE 1: Modal Transferencia Dividida (Nueva o Dividir Existente)
    const [modalSplitVisible, setModalSplitVisible] = useState(false);
    const [guardandoSplit, setGuardandoSplit] = useState(false);
    const [pagoADividir, setPagoADividir] = useState<Pago | null>(null);
    const [splitPropId, setSplitPropId] = useState<number | null>(null);
    const [splitDropdownAbierto, setSplitDropdownAbierto] = useState(false);
    const [splitMontoTotal, setSplitMontoTotal] = useState('');
    const [splitMetodo, setSplitMetodo] = useState<string>('TRANSFERENCIA');
    const [splitEstado, setSplitEstado] = useState<EstadoPago>('APROBADO');
    const [splitVoucher, setSplitVoucher] = useState<string | null>(null);
    const [splitPartidas, setSplitPartidas] = useState<SplitPartidaForm[]>([
        crearPartidaVacia('MANTENIMIENTO'),
        crearPartidaVacia('EXTRAORDINARIO'),
    ]);

    // FASE 2: Modal Exportador PDF de Vouchers
    const [modalPdfVisible, setModalPdfVisible] = useState(false);
    const [generandoPdf, setGenerandoPdf] = useState(false);
    const [pdfAlcanceProp, setPdfAlcanceProp] = useState<'TODOS' | 'UNO'>('TODOS');
    const [pdfPropId, setPdfPropId] = useState<number | null>(null);
    const [pdfPropDropdown, setPdfPropDropdown] = useState(false);
    const [pdfTipoCuenta, setPdfTipoCuenta] = useState<'TODOS' | TipoCuentaPago>('TODOS');
    const [pdfEstado, setPdfEstado] = useState<'APROBADO' | 'TODOS' | 'PENDIENTE_VALIDACION'>('APROBADO');
    const [pdfSoloConImagen, setPdfSoloConImagen] = useState(false);
    const [pdfIncluirFotos, setPdfIncluirFotos] = useState(true);
    const [pdfFechaDesde, setPdfFechaDesde] = useState('');
    const [pdfFechaHasta, setPdfFechaHasta] = useState('');
    const [pdfNombreArchivo, setPdfNombreArchivo] = useState('');

    // Modal Visor Voucher / Soporte
    const [visorAbierto, setVisorAbierto] = useState(false);
    const [pagoEnVisor, setPagoEnVisor] = useState<Pago | null>(null);
    const [soporteEnVisor, setSoporteEnVisor] = useState<{ titulo: string; subtitulo: string; url: string } | null>(null);

    // Módulo Servicios / Reparaciones
    const [cargoExpandidoId, setCargoExpandidoId] = useState<number | null>(null);
    const [modalCargoVisible, setModalCargoVisible] = useState(false);
    const [guardandoCargo, setGuardandoCargo] = useState(false);
    const [cargoTitulo, setCargoTitulo] = useState('');
    const [cargoDesc, setCargoDesc] = useState('');
    const [cargoCategoria, setCargoCategoria] = useState<'REPARACION' | 'SERVICIO' | 'MEJORA' | 'OTRO'>('REPARACION');
    const [cargoModo, setCargoModo] = useState<'DIVIDIR_TOTAL' | 'MONTO_FIJO_UNIDAD'>('DIVIDIR_TOTAL');
    const [cargoMonto, setCargoMonto] = useState('');
    const [cargoAlcance, setCargoAlcance] = useState<'TODOS' | 'TORRE' | 'APARTAMENTOS'>('TODOS');
    const [cargoTorreSel, setCargoTorreSel] = useState('');
    const [cargoAptosSel, setCargoAptosSel] = useState<string[]>([]);
    const [cargoResponsable, setCargoResponsable] = useState<'AMBOS' | 'PROPIETARIO' | 'INQUILINO'>('AMBOS');
    const [cargoFechaLimite, setCargoFechaLimite] = useState('');
    const [cargoSoporteUri, setCargoSoporteUri] = useState<string | null>(null);

    useEffect(() => {
        const currentSession = SessionStore.getSession();
        if (currentSession) {
            setSession(currentSession);
        }
        void cargarDatos();
    }, []);

    useEffect(() => {
        setPaginaActual(1);
    }, [filtroEstado, busqueda]);

    const cargarDatos = async () => {
        setCargando(true);
        const headers = SessionStore.getAuthHeaders();
        try {
            const [resProps, resPagos, resCargos] = await Promise.all([
                fetch(`${API_BASE}/propietarios?idResidencial=${idResidencial}`, { headers }),
                fetch(`${API_BASE}/pagos?idResidencial=${idResidencial}`, { headers }),
                fetch(`${API_BASE}/cargos-extraordinarios?idResidencial=${idResidencial}`, { headers }).catch(() => null),
            ]);

            if (
                SessionStore.handleUnauthorized(resProps.status, router) ||
                SessionStore.handleUnauthorized(resPagos.status, router) ||
                (resCargos && SessionStore.handleUnauthorized(resCargos.status, router))
            ) {
                return;
            }

            if (resProps.ok) {
                const dataProps = await resProps.json();
                setPropietarios(dataProps);
            }

            if (resPagos.ok) {
                const dataPagos = await resPagos.json();

                const pagosNormalizados: Pago[] = dataPagos.map((p: any) => {
                    let estadoNorm = String(p.estado || '').toUpperCase().trim();
                    if (estadoNorm === 'APROBADO' || estadoNorm === 'VERDE') estadoNorm = 'APROBADO';
                    else if (estadoNorm === 'RECHAZADO' || estadoNorm === 'ROJO') estadoNorm = 'RECHAZADO';
                    else estadoNorm = 'PENDIENTE_VALIDACION';

                    let metodoNorm = String(p.metodoPago || '').toUpperCase().trim();
                    if (metodoNorm.includes('EFECTIVO')) metodoNorm = 'EFECTIVO';
                    else if (metodoNorm.includes('TARJETA')) metodoNorm = 'TARJETA';
                    else metodoNorm = 'TRANSFERENCIA';

                    const rawTipo = String(p.tipoCuenta || '').toUpperCase().trim();
                    const tipoNorm: TipoCuentaPago =
                        rawTipo === 'EXTRAORDINARIO' || p.idCargoUnidad
                            ? 'EXTRAORDINARIO'
                            : rawTipo === 'GAS' || String(p.concepto || '').toLowerCase().includes('gas')
                                ? 'GAS'
                                : 'MANTENIMIENTO';

                    return {
                        ...p,
                        comprobanteUrl: p.comprobanteUrl && String(p.comprobanteUrl).trim() ? p.comprobanteUrl : null,
                        tipoCuenta: tipoNorm,
                        idCargoUnidad: p.idCargoUnidad ?? null,
                        grupoPago: p.grupoPago && String(p.grupoPago).trim() ? String(p.grupoPago).trim() : null,
                        montoTransferencia: p.montoTransferencia != null ? Number(p.montoTransferencia) : null,
                        estado: estadoNorm as EstadoPago,
                        metodoPago: metodoNorm,
                    };
                });

                pagosNormalizados.sort((a, b) => b.id - a.id);
                setPagos(pagosNormalizados);
            }

            if (resCargos?.ok) {
                const dataCargos = await resCargos.json();
                setCargosResumen(Array.isArray(dataCargos) ? dataCargos : []);
            }
        } catch (error) {
            console.error('Error cargando finanzas:', error);
            ResiAlert.error('Error de Red', 'No se pudieron sincronizar las transacciones financieras.');
        } finally {
            setCargando(false);
        }
    };

    const mapaPropietarios = useMemo(() => {
        const map = new Map<number, Propietario>();
        propietarios.forEach((p) => map.set(p.id, p));
        return map;
    }, [propietarios]);

    const conteoPorGrupoPago = useMemo(() => {
        const map = new Map<string, number>();
        pagos.forEach((p) => {
            if (p.grupoPago) {
                map.set(p.grupoPago, (map.get(p.grupoPago) || 0) + 1);
            }
        });
        return map;
    }, [pagos]);

    const torresDisponibles = useMemo(() => {
        const setTorres = new Set<string>();
        propietarios.forEach((p) => {
            const t = p.torre && p.torre.trim() ? p.torre.trim() : determinarTorreSimple(p.apto);
            setTorres.add(t);
        });
        return Array.from(setTorres).sort();
    }, [propietarios]);

    const obtenerCargosParaProp = (propId: number | null) => {
        if (!propId) return [];
        const lista: Array<{ idCargoUnidad: number; titulo: string; pendiente: number; estado: string }> = [];
        cargosResumen.forEach((resumen) => {
            if (resumen.cargo.estado === 'CANCELADO') return;
            const u = resumen.unidades.find((x) => Number(x.idPropietario) === Number(propId));
            if (u) {
                const pend = Math.max(0, Number(u.montoAsignado || 0) - Number(u.montoPagado || 0));
                lista.push({
                    idCargoUnidad: u.id,
                    titulo: resumen.cargo.titulo,
                    pendiente: pend,
                    estado: u.estado,
                });
            }
        });
        return lista;
    };

    const cargosDisponiblesParaPropietario = useMemo(
        () => obtenerCargosParaProp(formPropId),
        [cargosResumen, formPropId]
    );

    const cargosDisponiblesParaSplit = useMemo(
        () => obtenerCargosParaProp(splitPropId),
        [cargosResumen, splitPropId]
    );

    // Solo permite reclasificar sin tocar balance cuando se migra un pago viejo APROBADO desde MANTENIMIENTO hacia SERVICIO o GAS
    const mostrarSwitchReclasificar = useMemo(() => {
        if (!pagoEditando) return false;
        if (pagoEditando.estado !== 'APROBADO' || formEstado !== 'APROBADO') return false;
        if (pagoEditando.tipoCuenta !== 'MANTENIMIENTO') return false;
        if (formTipoCuenta === 'MANTENIMIENTO') return false;
        const montoNum = Number(formMonto);
        return Number.isFinite(montoNum) && Math.abs(montoNum - Number(pagoEditando.monto)) <= 0.001;
    }, [pagoEditando, formEstado, formMonto, formTipoCuenta]);

    // Cálculos en vivo para Transferencia Dividida
    const resumenSplit = useMemo(() => {
        const sumaPartidas = splitPartidas.reduce((acc, item) => {
            const val = parseFloat(item.monto);
            return acc + (Number.isFinite(val) && val > 0 ? val : 0);
        }, 0);
        const totalObjetivo = parseFloat(splitMontoTotal);
        const tieneObjetivo = Number.isFinite(totalObjetivo) && totalObjetivo > 0;
        const diferencia = tieneObjetivo ? Number((totalObjetivo - sumaPartidas).toFixed(2)) : 0;
        const cuadraExacto = !tieneObjetivo || Math.abs(diferencia) <= 0.05;
        return {
            sumaPartidas: Number(sumaPartidas.toFixed(2)),
            totalObjetivo: tieneObjetivo ? Number(totalObjetivo.toFixed(2)) : sumaPartidas,
            tieneObjetivo,
            diferencia,
            cuadraExacto,
        };
    }, [splitPartidas, splitMontoTotal]);

    // Preview en vivo para Exportación PDF de Vouchers
    const pagosFiltradosParaPdf = useMemo(() => {
        const desde = pdfFechaDesde.trim();
        const hasta = pdfFechaHasta.trim();

        return pagos.filter((p) => {
            if (pdfAlcanceProp === 'UNO') {
                if (!pdfPropId || Number(p.idPropietario) !== Number(pdfPropId)) return false;
            }
            if (pdfTipoCuenta !== 'TODOS' && p.tipoCuenta !== pdfTipoCuenta) return false;
            if (pdfEstado !== 'TODOS' && p.estado !== pdfEstado) return false;
            if (pdfSoloConImagen && !resolverUrlImagen(p.comprobanteUrl)) return false;

            const fechaSoloDia = String(p.fechaPago || '').split('T')[0].trim();
            if (desde && fechaSoloDia && fechaSoloDia < desde) return false;
            if (hasta && fechaSoloDia && fechaSoloDia > hasta) return false;
            return true;
        });
    }, [pagos, pdfAlcanceProp, pdfPropId, pdfTipoCuenta, pdfEstado, pdfSoloConImagen, pdfFechaDesde, pdfFechaHasta]);

    const resumenPdf = useMemo(() => {
        let totalGeneral = 0;
        let totalMant = 0;
        let totalExtra = 0;
        let totalGas = 0;
        let conImagen = 0;
        const vouchersUnicos = new Set<string>();

        pagosFiltradosParaPdf.forEach((p) => {
            const m = Number(p.monto || 0);
            totalGeneral += m;
            if (p.tipoCuenta === 'EXTRAORDINARIO') totalExtra += m;
            else if (p.tipoCuenta === 'GAS') totalGas += m;
            else totalMant += m;

            const url = resolverUrlImagen(p.comprobanteUrl);
            if (url) {
                conImagen += 1;
                vouchersUnicos.add(url);
            }
        });

        return {
            cantidad: pagosFiltradosParaPdf.length,
            conImagen,
            vouchersUnicos: vouchersUnicos.size,
            totalGeneral,
            totalMant,
            totalExtra,
            totalGas,
        };
    }, [pagosFiltradosParaPdf]);

    const unidadesImpactadasPreview = useMemo(() => {
        if (cargoAlcance === 'TODOS') return propietarios.length;
        if (cargoAlcance === 'TORRE') {
            if (!cargoTorreSel) return 0;
            const obj = cargoTorreSel.trim().toUpperCase();
            return propietarios.filter((p) => {
                const t = (p.torre && p.torre.trim() ? p.torre.trim() : determinarTorreSimple(p.apto)).toUpperCase();
                return t === obj;
            }).length;
        }
        return cargoAptosSel.length;
    }, [cargoAlcance, cargoTorreSel, cargoAptosSel, propietarios]);

    const calculoPreview = useMemo(() => {
        const num = parseFloat(cargoMonto) || 0;
        const cant = unidadesImpactadasPreview;
        if (num <= 0 || cant <= 0) return { total: 0, porUnidad: 0 };
        if (cargoModo === 'MONTO_FIJO_UNIDAD') {
            return { total: num * cant, porUnidad: num };
        }
        return { total: num, porUnidad: num / cant };
    }, [cargoMonto, cargoModo, unidadesImpactadasPreview]);

    const getPropInfo = (idProp: number) => {
        const p = mapaPropietarios.get(idProp);
        return p ? `Apto ${p.apto} • ${String(p.nombre || '').replace(/\s+/g, ' ').trim()}` : 'Propietario Desconocido';
    };

    const getPropBalanceInfo = (idProp: number) => {
        const p = mapaPropietarios.get(idProp);
        if (!p) return null;
        const abonado = Number(p.totalAbonado ?? 0);
        const bal = Number(p.balance ?? 0);
        return `Abonado: RD$ ${abonado.toLocaleString()} | Balance: RD$ ${bal.toLocaleString()}`;
    };

    const abrirModalNuevoManual = () => {
        setPagoEditando(null);
        setFormPropId(null);
        setFormTipoCuenta('MANTENIMIENTO');
        setFormCargoUnidadId(null);
        setFormMonto('');
        setFormMetodo('EFECTIVO');
        setFormConcepto('');
        setFormEstado('APROBADO');
        setFormVoucher(null);
        setSoloReclasificar(false);
        setDropdownAbierto(false);
        setModalVisible(true);
    };

    // FASE 1: Abrir Modal Transferencia Dividida (Nuevo)
    const abrirModalNuevoSplit = () => {
        setPagoADividir(null);
        setSplitPropId(null);
        setSplitDropdownAbierto(false);
        setSplitMontoTotal('');
        setSplitMetodo('TRANSFERENCIA');
        setSplitEstado('APROBADO');
        setSplitVoucher(null);
        setSplitPartidas([
            { ...crearPartidaVacia('MANTENIMIENTO'), concepto: 'Pago Mantenimiento' },
            crearPartidaVacia('EXTRAORDINARIO'),
        ]);
        setModalSplitVisible(true);
    };

    // FASE 1: Abrir Modal para Dividir un Pago Existente
    const abrirModalDividirExistente = (pago: Pago) => {
        const p = mapaPropietarios.get(pago.idPropietario);
        const sufijo = p ? ` - Apto ${p.apto}` : '';
        setPagoADividir(pago);
        setSplitPropId(pago.idPropietario);
        setSplitDropdownAbierto(false);
        setSplitMontoTotal(String(pago.monto));
        setSplitMetodo(pago.metodoPago || 'TRANSFERENCIA');
        setSplitEstado('APROBADO');
        setSplitVoucher(resolverUrlImagen(pago.comprobanteUrl));
        setSplitPartidas([
            {
                ...crearPartidaVacia(pago.tipoCuenta || 'MANTENIMIENTO'),
                idCargoUnidad: pago.idCargoUnidad ?? null,
                monto: '',
                concepto: pago.concepto || `Pago Mantenimiento${sufijo}`,
            },
            {
                ...crearPartidaVacia('EXTRAORDINARIO'),
                monto: '',
                concepto: `Servicio extraordinario${sufijo}`,
            },
        ]);
        setModalSplitVisible(true);
    };

    const actualizarPartidaSplit = (uid: string, cambios: Partial<SplitPartidaForm>) => {
        setSplitPartidas((prev) => prev.map((item) => (item.uid === uid ? { ...item, ...cambios } : item)));
    };

    const agregarPartidaSplit = () => {
        setSplitPartidas((prev) => [...prev, crearPartidaVacia('EXTRAORDINARIO')]);
    };

    const eliminarPartidaSplit = (uid: string) => {
        const minimo = pagoADividir ? 2 : 1;
        if (splitPartidas.length <= minimo) {
            ResiAlert.warning(
                'Mínimo de Partidas',
                pagoADividir
                    ? 'Para dividir una transferencia existente necesitas al menos 2 partidas.'
                    : 'Debe haber al menos 1 partida.'
            );
            return;
        }
        setSplitPartidas((prev) => prev.filter((item) => item.uid !== uid));
    };

    const asignarRestanteAPartida = (uid: string) => {
        const totalObj = parseFloat(splitMontoTotal);
        if (!Number.isFinite(totalObj) || totalObj <= 0) return;
        const sumaOtras = splitPartidas.reduce((acc, item) => {
            if (item.uid === uid) return acc;
            const v = parseFloat(item.monto);
            return acc + (Number.isFinite(v) && v > 0 ? v : 0);
        }, 0);
        const restante = Math.max(0, Number((totalObj - sumaOtras).toFixed(2)));
        actualizarPartidaSplit(uid, { monto: restante > 0 ? restante.toFixed(2) : '' });
    };

    const guardarPagoDividido = async () => {
        if (!splitPropId) {
            ResiAlert.warning('Falta Propietario', 'Selecciona el apartamento / propietario que realizó la transferencia.');
            return;
        }
        if (pagoADividir && splitPartidas.length < 2) {
            ResiAlert.warning('Mínimo 2 Partidas', 'Para dividir un pago existente debes definir al menos 2 conceptos.');
            return;
        }

        const partidasPayload: Array<{
            tipoCuenta: TipoCuentaPago;
            idCargoUnidad: number | null;
            monto: number;
            concepto: string;
        }> = [];

        for (let i = 0; i < splitPartidas.length; i++) {
            const item = splitPartidas[i];
            const montoNum = parseFloat(item.monto);
            if (!Number.isFinite(montoNum) || montoNum <= 0) {
                ResiAlert.warning('Monto Inválido', `Revisa el monto de la partida #${i + 1}: debe ser mayor a RD$ 0.00.`);
                return;
            }
            if (!item.concepto.trim()) {
                ResiAlert.warning('Concepto Vacío', `Escribe un concepto claro para la partida #${i + 1}.`);
                return;
            }
            partidasPayload.push({
                tipoCuenta: item.tipoCuenta,
                idCargoUnidad: item.tipoCuenta === 'EXTRAORDINARIO' ? item.idCargoUnidad : null,
                monto: Number(montoNum.toFixed(2)),
                concepto: item.concepto.trim(),
            });
        }

        if (resumenSplit.tieneObjetivo && !resumenSplit.cuadraExacto) {
            ResiAlert.warning(
                'La suma no cuadra',
                `Las partidas suman ${formatRD(resumenSplit.sumaPartidas)}, pero el total de la transferencia es ${formatRD(resumenSplit.totalObjetivo)} (diferencia: ${formatRD(Math.abs(resumenSplit.diferencia))}).`
            );
            return;
        }

        setGuardandoSplit(true);
        try {
            const base64Nuevo = extraerBase64Nuevo(splitVoucher);
            const payload: Record<string, any> = {
                idResidencial,
                idPropietario: splitPropId,
                fechaPago: pagoADividir ? pagoADividir.fechaPago : new Date().toISOString(),
                metodoPago: splitMetodo,
                estado: splitEstado,
                montoTotal: resumenSplit.tieneObjetivo ? resumenSplit.totalObjetivo : resumenSplit.sumaPartidas,
                partidas: partidasPayload,
            };

            if (base64Nuevo) {
                payload.comprobanteImgBase64 = base64Nuevo;
            } else if (pagoADividir && splitVoucher === null && pagoADividir.comprobanteUrl) {
                payload.comprobanteUrl = '';
            } else if (pagoADividir?.comprobanteUrl) {
                payload.comprobanteUrl = pagoADividir.comprobanteUrl;
            }

            const url = pagoADividir
                ? `${API_BASE}/pagos/${pagoADividir.id}/dividir`
                : `${API_BASE}/pagos/dividido`;

            const res = await fetch(url, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });

            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setModalSplitVisible(false);
                await cargarDatos();
                ResiAlert.success(
                    pagoADividir ? 'Transferencia Dividida' : 'Pago Dividido Registrado',
                    `Se aplicó la transferencia de ${getPropInfo(splitPropId)} por ${formatRD(resumenSplit.sumaPartidas)} en ${partidasPayload.length} conceptos separados compartiendo el mismo comprobante.`
                );
            } else {
                const errData = await res.json().catch(() => null);
                ResiAlert.error(
                    'No se pudo dividir',
                    errData?.message || 'Verifica que el backend actualizado con /api/pagos/dividido ya esté desplegado.'
                );
            }
        } catch (error) {
            console.error('Error guardando pago dividido:', error);
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor para registrar el pago dividido.');
        } finally {
            setGuardandoSplit(false);
        }
    };

    // FASE 2: Abrir Modal PDF y Generar HTML/PDF
    const generarNombreSugeridoPdf = (alcance: 'TODOS' | 'UNO', propId: number | null) => {
        const hoy = new Date().toISOString().split('T')[0];
        if (alcance === 'UNO' && propId) {
            const p = mapaPropietarios.get(propId);
            const apto = p?.apto ? `Apto_${p.apto}` : `Prop_${propId}`;
            return sanitizarNombrePdf(`Vouchers_${apto}_${hoy}`);
        }
        return sanitizarNombrePdf(`Vouchers_ResiFlow_${hoy}`);
    };

    // FASE 2: Abrir Modal PDF
    const abrirModalExportarPdf = () => {
        const primerProp = propietarios[0]?.id ?? null;
        setPdfAlcanceProp('TODOS');
        setPdfPropId(primerProp);
        setPdfPropDropdown(false);
        setPdfTipoCuenta('TODOS');
        setPdfEstado('APROBADO');
        setPdfSoloConImagen(false);
        setPdfIncluirFotos(true);
        setPdfFechaDesde('');
        setPdfFechaHasta('');
        setPdfNombreArchivo(generarNombreSugeridoPdf('TODOS', null));
        setModalPdfVisible(true);
    };

    const construirHtmlPdfVouchers = (): string => {
        const nombreRes = session?.torre || `Residencial #${idResidencial}`;
        const fechaHoy = new Date().toLocaleString('es-DO', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });

        const filtroPropTxt =
            pdfAlcanceProp === 'UNO' && pdfPropId
                ? getPropInfo(pdfPropId)
                : `Todos los Propietarios (${propietarios.length} unidades)`;
        const filtroCuentaTxt =
            pdfTipoCuenta === 'TODOS'
                ? 'Todas las cuentas (Mantenimiento, Servicios Extraordinarios y Gas GLP)'
                : `Solo ${etiquetaTipoCuenta(pdfTipoCuenta)}`;
        const filtroEstadoTxt =
            pdfEstado === 'TODOS'
                ? 'Todos los estados'
                : pdfEstado === 'APROBADO'
                    ? 'Solo Aprobados'
                    : 'Solo Por Validar';
        const filtroRangoTxt =
            pdfFechaDesde.trim() || pdfFechaHasta.trim()
                ? `${pdfFechaDesde.trim() || 'Inicio'} hasta ${pdfFechaHasta.trim() || 'Hoy'}`
                : 'Histórico completo (Todos los tiempos)';

        // Agrupar por propietario ordenado por apartamento
        const gruposProp = new Map<number, Pago[]>();
        pagosFiltradosParaPdf.forEach((p) => {
            const arr = gruposProp.get(p.idPropietario) || [];
            arr.push(p);
            gruposProp.set(p.idPropietario, arr);
        });

        const entradasOrdenadas = Array.from(gruposProp.entries()).sort((a, b) => {
            const pA = mapaPropietarios.get(a[0])?.apto || '';
            const pB = mapaPropietarios.get(b[0])?.apto || '';
            return pA.localeCompare(pB, 'es', { numeric: true });
        });

        const bloquesPorPropietarioHtml = entradasOrdenadas
            .map(([idProp, listaProp]) => {
                const prop = mapaPropietarios.get(idProp);
                const tituloProp = prop
                    ? `Apto ${escapeHtml(prop.apto)} — ${escapeHtml(prop.nombre)}`
                    : `Propietario #${idProp}`;

                const subtotalProp = listaProp.reduce((acc, x) => acc + Number(x.monto || 0), 0);
                const subMant = listaProp
                    .filter((x) => x.tipoCuenta === 'MANTENIMIENTO')
                    .reduce((acc, x) => acc + Number(x.monto || 0), 0);
                const subExtra = listaProp
                    .filter((x) => x.tipoCuenta === 'EXTRAORDINARIO')
                    .reduce((acc, x) => acc + Number(x.monto || 0), 0);
                const subGas = listaProp
                    .filter((x) => x.tipoCuenta === 'GAS')
                    .reduce((acc, x) => acc + Number(x.monto || 0), 0);

                // Orden cronológico descendente (más reciente primero)
                const ordenados = [...listaProp].sort((x, y) => {
                    const fx = String(x.fechaPago || '');
                    const fy = String(y.fechaPago || '');
                    return fy.localeCompare(fx) || y.id - x.id;
                });

                // Agrupamos los pagos con mismo grupoPago para no duplicar la misma imagen de voucher 3 veces
                interface BloqueComprobante {
                    key: string;
                    esDividido: boolean;
                    grupoPago: string | null;
                    montoTransferencia: number | null;
                    items: Pago[];
                    voucherUrl: string | null;
                }

                const bloquesMap = new Map<string, BloqueComprobante>();
                ordenados.forEach((pago) => {
                    const key = pago.grupoPago ? `GRP_${pago.grupoPago}` : `SINGLE_${pago.id}`;
                    const existente = bloquesMap.get(key);
                    if (existente) {
                        existente.items.push(pago);
                        if (!existente.voucherUrl) existente.voucherUrl = resolverUrlImagen(pago.comprobanteUrl);
                    } else {
                        bloquesMap.set(key, {
                            key,
                            esDividido: Boolean(pago.grupoPago),
                            grupoPago: pago.grupoPago ?? null,
                            montoTransferencia: pago.montoTransferencia ?? null,
                            items: [pago],
                            voucherUrl: resolverUrlImagen(pago.comprobanteUrl),
                        });
                    }
                });

                const filasTablaHtml = ordenados
                    .map((p) => {
                        const badgeClass =
                            p.tipoCuenta === 'EXTRAORDINARIO'
                                ? 'pill-extra'
                                : p.tipoCuenta === 'GAS'
                                    ? 'pill-gas'
                                    : 'pill-mant';
                        const estClass =
                            p.estado === 'APROBADO'
                                ? 'st-ok'
                                : p.estado === 'RECHAZADO'
                                    ? 'st-err'
                                    : 'st-warn';
                        return `
                            <tr>
                                <td>#${p.id}</td>
                                <td>${escapeHtml(String(p.fechaPago || '').split('T')[0] || 'Sin fecha')}</td>
                                <td><span class="pill ${badgeClass}">${escapeHtml(etiquetaTipoCuenta(p.tipoCuenta))}</span></td>
                                <td>${escapeHtml(p.concepto)}${p.grupoPago ? `<br/><span class="muted-xs">Transferencia dividida (${escapeHtml(p.grupoPago)})</span>` : ''}</td>
                                <td>${escapeHtml(p.metodoPago)}</td>
                                <td><span class="st ${estClass}">${escapeHtml(p.estado.replace('_', ' '))}</span></td>
                                <td class="num">${escapeHtml(formatRD(p.monto))}</td>
                            </tr>
                        `;
                    })
                    .join('');

                const tarjetasVouchersHtml = Array.from(bloquesMap.values())
                    .map((blq) => {
                        const primero = blq.items[0];
                        const fechaStr = String(primero.fechaPago || '').split('T')[0] || 'Sin fecha';
                        const sumaBloque = blq.items.reduce((a, x) => a + Number(x.monto || 0), 0);

                        const desgloseLineas = blq.items
                            .map((it) => {
                                const badgeClass =
                                    it.tipoCuenta === 'EXTRAORDINARIO'
                                        ? 'pill-extra'
                                        : it.tipoCuenta === 'GAS'
                                            ? 'pill-gas'
                                            : 'pill-mant';
                                return `
                                    <div class="split-line">
                                        <div>
                                            <span class="pill ${badgeClass}">${escapeHtml(etiquetaTipoCuenta(it.tipoCuenta))}</span>
                                            <strong style="margin-left:6px;">#${it.id}</strong> — ${escapeHtml(it.concepto)}
                                        </div>
                                        <div class="split-amt">${escapeHtml(formatRD(it.monto))}</div>
                                    </div>
                                `;
                            })
                            .join('');

                        const imgSection = pdfIncluirFotos
                            ? blq.voucherUrl
                                ? `<div class="img-box"><img src="${escapeHtml(blq.voucherUrl)}" alt="Comprobante" /></div>`
                                : `<div class="no-img-box">Transacción registrada en ${escapeHtml(primero.metodoPago)} sin imagen de voucher adjunta.</div>`
                            : '';

                        return `
                            <div class="voucher-card">
                                <div class="voucher-card-head">
                                    <div>
                                        <div class="vc-title">
                                            ${blq.esDividido ? `Transferencia Dividida (${blq.items.length} partida${blq.items.length > 1 ? 's' : ''})` : `Comprobante #${primero.id}`}
                                        </div>
                                        <div class="vc-meta">
                                            ${tituloProp} • Fecha: ${escapeHtml(fechaStr)} • Método: ${escapeHtml(primero.metodoPago)} • Estado: ${escapeHtml(primero.estado.replace('_', ' '))}
                                        </div>
                                    </div>
                                    <div class="vc-total">
                                        <div class="vc-total-val">${escapeHtml(formatRD(sumaBloque))}</div>
                                        ${blq.esDividido && blq.montoTransferencia && Math.abs(blq.montoTransferencia - sumaBloque) > 0.05
                            ? `<div class="muted-xs">Total voucher: ${escapeHtml(formatRD(blq.montoTransferencia))}</div>`
                            : ''}
                                    </div>
                                </div>
                                <div class="split-lines-wrap">${desgloseLineas}</div>
                                ${imgSection}
                            </div>
                        `;
                    })
                    .join('');

                return `
                    <section class="owner-section">
                        <div class="owner-banner">
                            <div>
                                <h2>${tituloProp}</h2>
                                <p>${listaProp.length} pago(s) • Mant: ${escapeHtml(formatRD(subMant))} | Servicios: ${escapeHtml(formatRD(subExtra))} | Gas: ${escapeHtml(formatRD(subGas))}</p>
                            </div>
                            <div class="owner-total">${escapeHtml(formatRD(subtotalProp))}</div>
                        </div>

                        <table>
                            <thead>
                                <tr>
                                    <th style="width:52px;">ID</th>
                                    <th style="width:86px;">Fecha</th>
                                    <th style="width:120px;">Cuenta</th>
                                    <th>Concepto</th>
                                    <th style="width:92px;">Método</th>
                                    <th style="width:92px;">Estado</th>
                                    <th style="width:104px;text-align:right;">Monto</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${filasTablaHtml}
                            </tbody>
                        </table>

                        ${pdfIncluirFotos ? `<div class="vouchers-grid">${tarjetasVouchersHtml}</div>` : ''}
                    </section>
                `;
            })
            .join('');

        return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(sanitizarNombrePdf(pdfNombreArchivo, 'Vouchers_ResiFlow'))}</title>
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
        min-width: 240px;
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
    .kpi.extra { border-top-color: #0F766E; }
    .kpi.gas { border-top-color: #D97706; }
    .kpi.total { border-top-color: #059669; background: #ECFDF5; }
    .kpi-lbl { font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; }
    .kpi-val { font-size: 15px; font-weight: 900; color: #0F172A; margin-top: 3px; }
    .owner-section { margin-bottom: 26px; }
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
    .owner-total { font-size: 16px; font-weight: 900; color: #6EE7B7; white-space: nowrap; }
    table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 14px;
        font-size: 11px;
    }
    th {
        background: #F1F5F9;
        color: #334155;
        text-align: left;
        padding: 7px 8px;
        font-weight: 800;
        border-bottom: 2px solid #CBD5E1;
    }
    td {
        padding: 7px 8px;
        border-bottom: 1px solid #E2E8F0;
        vertical-align: top;
    }
    td.num { text-align: right; font-weight: 800; white-space: nowrap; color: #065F46; }
    .pill {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 6px;
        font-size: 9.5px;
        font-weight: 800;
        text-transform: uppercase;
    }
    .pill-mant { background: #E0E7FF; color: #3730A3; }
    .pill-extra { background: #CCFBF1; color: #115E59; }
    .pill-gas { background: #FEF3C7; color: #92400E; }
    .st { font-size: 9.5px; font-weight: 800; }
    .st-ok { color: #059669; }
    .st-warn { color: #D97706; }
    .st-err { color: #DC2626; }
    .muted-xs { font-size: 10px; color: #64748B; }
    .vouchers-grid { display: block; }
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
        align-items: flex-start;
        border-bottom: 1px solid #E2E8F0;
        padding-bottom: 8px;
        margin-bottom: 8px;
        gap: 10px;
    }
    .vc-title { font-size: 13px; font-weight: 800; color: #0F172A; }
    .vc-meta { font-size: 10.5px; color: #64748B; margin-top: 2px; }
    .vc-total { text-align: right; }
    .vc-total-val { font-size: 14px; font-weight: 900; color: #059669; white-space: nowrap; }
    .split-lines-wrap { margin-bottom: 8px; }
    .split-line {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        padding: 5px 8px;
        background: #F8FAFC;
        border-radius: 6px;
        margin-bottom: 4px;
        font-size: 11px;
    }
    .split-amt { font-weight: 800; white-space: nowrap; color: #0F172A; }
    .img-box {
        text-align: center;
        background: #F8FAFC;
        border: 1px dashed #CBD5E1;
        border-radius: 8px;
        padding: 8px;
    }
    .img-box img {
        max-width: 100%;
        max-height: 360px;
        object-fit: contain;
        border-radius: 6px;
    }
    .no-img-box {
        background: #F8FAFC;
        border: 1px dashed #CBD5E1;
        border-radius: 8px;
        padding: 8px 10px;
        color: #64748B;
        font-style: italic;
        font-size: 11px;
    }
    .footer-note {
        margin-top: 24px;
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
            <div class="doc-brand">ResiFlow • Auditoría y Respaldo Financiero</div>
            <h1 class="doc-title">Relación Organizada de Pagos y Vouchers</h1>
            <p class="doc-sub">${escapeHtml(nombreRes)} • Emitido el ${escapeHtml(fechaHoy)}</p>
        </div>
        <div class="doc-meta-box">
            <div><strong>Propietario:</strong> ${escapeHtml(filtroPropTxt)}</div>
            <div><strong>Cuenta:</strong> ${escapeHtml(filtroCuentaTxt)}</div>
            <div><strong>Estado:</strong> ${escapeHtml(filtroEstadoTxt)}</div>
            <div><strong>Período:</strong> ${escapeHtml(filtroRangoTxt)}</div>
        </div>
    </header>

    <section class="kpi-grid">
        <div class="kpi total">
            <div class="kpi-lbl">Total Consolidado (${resumenPdf.cantidad} pagos)</div>
            <div class="kpi-val">${escapeHtml(formatRD(resumenPdf.totalGeneral))}</div>
        </div>
        <div class="kpi">
            <div class="kpi-lbl">Mantenimiento</div>
            <div class="kpi-val">${escapeHtml(formatRD(resumenPdf.totalMant))}</div>
        </div>
        <div class="kpi extra">
            <div class="kpi-lbl">Servicios / Reparaciones</div>
            <div class="kpi-val">${escapeHtml(formatRD(resumenPdf.totalExtra))}</div>
        </div>
        <div class="kpi gas">
            <div class="kpi-lbl">Gas GLP</div>
            <div class="kpi-val">${escapeHtml(formatRD(resumenPdf.totalGas))}</div>
        </div>
    </section>

    ${bloquesPorPropietarioHtml}

    <footer class="footer-note">
        Documento generado automáticamente por ResiFlow • ${resumenPdf.cantidad} registro(s) y ${resumenPdf.vouchersUnicos} comprobante(s) único(s) respaldado(s).
    </footer>
</body>
</html>`;
    };

    const exportarPdfVouchers = async (modo: ModoExportacionPdf = 'GUARDAR') => {
        if (pdfAlcanceProp === 'UNO' && !pdfPropId) {
            ResiAlert.warning('Selecciona Propietario', 'Elige un propietario específico o cambia el filtro a Todos.');
            return;
        }
        if (pagosFiltradosParaPdf.length === 0) {
            ResiAlert.warning('Sin Registros', 'No hay pagos ni vouchers que coincidan con los filtros seleccionados.');
            return;
        }

        const nombreElegido = pdfNombreArchivo.trim() || generarNombreSugeridoPdf(pdfAlcanceProp, pdfPropId);

        setGenerandoPdf(true);
        try {
            const html = construirHtmlPdfVouchers();
            const resultado = await exportarHtmlAPdf(html, nombreElegido, modo);

            if (resultado.cancelado) {
                ResiAlert.toast(resultado.mensaje || 'Guardado cancelado', 'INFO');
                return;
            }
            if (!resultado.ok) {
                ResiAlert.warning('Atención', resultado.mensaje || 'No se pudo completar la exportación.');
                return;
            }

            setModalPdfVisible(false);
            if (Platform.OS === 'android' && modo === 'GUARDAR') {
                ResiAlert.success(
                    'PDF Guardado',
                    `El archivo "${resultado.nombreFinal}" se guardó en la carpeta que seleccionaste.`
                );
            } else {
                ResiAlert.toast(resultado.mensaje || `PDF "${resultado.nombreFinal}" listo`, 'SUCCESS');
            }
        } catch (error) {
            console.error('Error generando PDF de vouchers:', error);
            ResiAlert.error(
                'Error al Exportar PDF',
                'No se pudo guardar el archivo PDF. Verifica los permisos de la carpeta o intenta nuevamente.'
            );
        } finally {
            setGenerandoPdf(false);
        }
    };

    const abrirModalCobrarCargoUnidad = (cargo: CargoExtraordinarioItem, unidad: CargoUnidadItem) => {
        const pendiente = Math.max(0, Number(unidad.montoAsignado || 0) - Number(unidad.montoPagado || 0));
        setPagoEditando(null);
        setFormPropId(unidad.idPropietario);
        setFormTipoCuenta('EXTRAORDINARIO');
        setFormCargoUnidadId(unidad.id);
        setFormMonto(pendiente > 0 ? pendiente.toFixed(2) : String(unidad.montoAsignado));
        setFormMetodo('EFECTIVO');
        setFormConcepto(`Pago ${cargo.titulo} - Apto ${unidad.apto}`);
        setFormEstado('APROBADO');
        setFormVoucher(null);
        setSoloReclasificar(false);
        setDropdownAbierto(false);
        setModalVisible(true);
    };

    const abrirModalNuevoCargo = () => {
        setCargoTitulo('');
        setCargoDesc('');
        setCargoCategoria('REPARACION');
        setCargoModo('DIVIDIR_TOTAL');
        setCargoMonto('');
        setCargoAlcance('TODOS');
        setCargoTorreSel(torresDisponibles[0] || '');
        setCargoAptosSel([]);
        setCargoResponsable('AMBOS');
        const enQuinceDias = new Date(Date.now() + 86400000 * 15).toISOString().split('T')[0];
        setCargoFechaLimite(enQuinceDias);
        setCargoSoporteUri(null);
        setModalCargoVisible(true);
    };

    const abrirModalEditarPago = (pago: Pago) => {
        setPagoEditando(pago);
        setFormPropId(pago.idPropietario);
        setFormTipoCuenta(pago.tipoCuenta || 'MANTENIMIENTO');
        setFormCargoUnidadId(pago.idCargoUnidad ?? null);
        setFormMonto(String(pago.monto));
        setFormMetodo(pago.metodoPago);
        setFormConcepto(pago.concepto || '');
        setFormEstado(pago.estado);
        setFormVoucher(resolverUrlImagen(pago.comprobanteUrl));
        setSoloReclasificar(true);
        setDropdownAbierto(false);
        setModalVisible(true);
    };

    const abrirVisorPantallaGrande = (pago: Pago) => {
        setSoporteEnVisor(null);
        setPagoEnVisor(pago);
        setVisorAbierto(true);
    };

    const abrirVisorSoporteCargo = (cargo: CargoExtraordinarioItem) => {
        const url = resolverUrlImagen(cargo.soporteUrl);
        if (!url) return;
        setPagoEnVisor(null);
        setSoporteEnVisor({
            titulo: cargo.titulo,
            subtitulo: `Cotización / Soporte • Total RD$ ${Number(cargo.montoTotal || 0).toLocaleString()}`,
            url,
        });
        setVisorAbierto(true);
    };

    const ejecutarCambioEstado = async (pagoActual: Pago, nuevoEstado: 'APROBADO' | 'RECHAZADO') => {
        try {
            const response = await fetch(`${API_BASE}/pagos/${pagoActual.id}`, {
                method: 'PUT',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    idResidencial,
                    idPropietario: pagoActual.idPropietario,
                    monto: pagoActual.monto,
                    metodoPago: pagoActual.metodoPago,
                    concepto: pagoActual.concepto,
                    fechaPago: pagoActual.fechaPago,
                    comprobanteUrl: pagoActual.comprobanteUrl ?? null,
                    tipoCuenta: pagoActual.tipoCuenta || 'MANTENIMIENTO',
                    idCargoUnidad: pagoActual.idCargoUnidad ?? null,
                    soloReclasificar: false,
                    estado: nuevoEstado,
                }),
            });
            if (SessionStore.handleUnauthorized(response.status, router)) return;

            if (response.ok) {
                await cargarDatos();
                if (nuevoEstado === 'APROBADO') {
                    const destino =
                        pagoActual.tipoCuenta === 'EXTRAORDINARIO'
                            ? 'al cargo de servicio / reparación'
                            : pagoActual.tipoCuenta === 'GAS'
                                ? 'al recibo de Gas GLP'
                                : 'al balance de mantenimiento';
                    ResiAlert.success(
                        'Pago Aprobado y Acreditado',
                        `El pago de ${getPropInfo(pagoActual.idPropietario)} por RD$ ${pagoActual.monto.toLocaleString()} fue aplicado ${destino}.`
                    );
                } else {
                    ResiAlert.info(
                        'Pago Rechazado',
                        `El comprobante #${pagoActual.id} fue marcado como rechazado y no afectará la cuenta de la unidad.`
                    );
                }
            } else {
                const errData = await response.json().catch(() => null);
                ResiAlert.error('Error en Validación', errData?.message || 'El servidor no pudo actualizar el estado del pago.');
            }
        } catch (error) {
            console.error('Error validando pago:', error);
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor al validar el pago.');
        }
    };

    const cambiarEstadoPago = (id: number, nuevoEstado: 'APROBADO' | 'RECHAZADO') => {
        const pagoActual = pagos.find((p) => p.id === id);
        if (!pagoActual) return;

        if (nuevoEstado === 'RECHAZADO') {
            ResiAlert.confirm({
                titulo: '¿Rechazar Comprobante?',
                mensaje: `Estás por rechazar el pago de ${getPropInfo(pagoActual.idPropietario)} por RD$ ${pagoActual.monto.toLocaleString()}.`,
                textoConfirmar: 'Sí, Rechazar',
                peligro: true,
                onConfirm: () => void ejecutarCambioEstado(pagoActual, 'RECHAZADO'),
            });
        } else {
            void ejecutarCambioEstado(pagoActual, 'APROBADO');
        }
    };

    const eliminarPagoAdmin = (pago: Pago) => {
        const esAprobado = pago.estado === 'APROBADO';
        const detalleEfecto = !esAprobado
            ? 'Este comprobante no está aprobado, por lo que no alterará ningún balance.'
            : pago.tipoCuenta === 'EXTRAORDINARIO'
                ? 'Se revertirá este cobro del servicio/reparación correspondiente (NO alterará el balance mensual de mantenimiento).'
                : pago.tipoCuenta === 'GAS'
                    ? 'El recibo de Gas GLP asociado volverá a estado PENDIENTE (NO alterará el balance de mantenimiento).'
                    : `ATENCIÓN: Como es un pago APROBADO de Mantenimiento, se restarán RD$ ${pago.monto.toLocaleString()} del balance y total abonado del propietario.`;

        ResiAlert.confirm({
            titulo: `¿Eliminar Pago #${pago.id}?`,
            mensaje: `${getPropInfo(pago.idPropietario)} • RD$ ${pago.monto.toLocaleString()} (${pago.concepto}).\n\n${detalleEfecto}`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_BASE}/pagos/${pago.id}`, {
                        method: 'DELETE',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;

                    if (res.ok) {
                        await cargarDatos();
                        ResiAlert.success(
                            'Pago Eliminado',
                            `El pago #${pago.id} fue eliminado permanentemente del historial.`
                        );
                    } else {
                        const errData = await res.json().catch(() => null);
                        ResiAlert.error('No se pudo eliminar', errData?.message || 'El servidor rechazó la eliminación.');
                    }
                } catch (error) {
                    ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
                }
            },
        });
    };

    const guardarPagoModal = async () => {
        if (!formPropId || !formMonto || !formConcepto.trim()) {
            ResiAlert.warning(
                'Campos Obligatorios',
                'Por favor selecciona el propietario, ingresa el monto en RD$ y escribe el concepto del pago.'
            );
            return;
        }

        const montoNumerico = Number(formMonto);
        if (formMonto.trim() === '' || !Number.isFinite(montoNumerico) || montoNumerico < 0) {
            ResiAlert.warning('Monto Inválido', 'Ingresa un monto numérico mayor o igual a RD$ 0.00.');
            return;
        }

        setGuardando(true);

        const base64Nuevo = extraerBase64Nuevo(formVoucher);
        const aplicarSoloReclasificar = mostrarSwitchReclasificar && soloReclasificar;

        const payload: Record<string, any> = {
            idResidencial: idResidencial,
            idPropietario: formPropId,
            monto: montoNumerico,
            metodoPago: formMetodo,
            concepto: formConcepto.trim(),
            estado: formEstado,
            tipoCuenta: formTipoCuenta,
            idCargoUnidad: formTipoCuenta === 'EXTRAORDINARIO' ? formCargoUnidadId : null,
            soloReclasificar: aplicarSoloReclasificar,
            fechaPago: pagoEditando ? pagoEditando.fechaPago : new Date().toISOString(),
        };

        if (base64Nuevo) {
            payload.comprobanteImg = base64Nuevo;
        } else if (formVoucher === null && pagoEditando?.comprobanteUrl) {
            payload.comprobanteUrl = '';
        } else if (pagoEditando?.comprobanteUrl) {
            payload.comprobanteUrl = pagoEditando.comprobanteUrl;
        }

        try {
            const esEdicion = pagoEditando !== null;
            const url = esEdicion ? `${API_BASE}/pagos/${pagoEditando.id}` : `${API_BASE}/pagos`;
            const metodoHttp = esEdicion ? 'PUT' : 'POST';

            const response = await fetch(url, {
                method: metodoHttp,
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (SessionStore.handleUnauthorized(response.status, router)) return;

            if (response.ok) {
                setModalVisible(false);
                await cargarDatos();
                ResiAlert.success(
                    aplicarSoloReclasificar
                        ? 'Pago Reclasificado'
                        : esEdicion
                            ? 'Transacción Modificada'
                            : 'Pago Manual Aplicado',
                    aplicarSoloReclasificar
                        ? `El pago #${pagoEditando?.id} se etiquetó como ${formTipoCuenta === 'EXTRAORDINARIO' ? 'Servicio / Reparación' : formTipoCuenta} sin alterar el balance histórico de mantenimiento.`
                        : esEdicion
                            ? `El pago #${pagoEditando?.id} fue actualizado y la cuenta de ${getPropInfo(formPropId)} se recalculó automáticamente.`
                            : `Se registró el pago de RD$ ${montoNumerico.toLocaleString()} para ${getPropInfo(formPropId)}.`
                );
            } else {
                const errData = await response.json().catch(() => null);
                ResiAlert.error('Error en Base de Datos', errData?.message || 'No se pudo guardar el pago en el servidor.');
            }
        } catch (error) {
            console.error('Error guardando pago:', error);
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor al guardar el pago.');
        } finally {
            setGuardando(false);
        }
    };

    const guardarNuevoCargoExtraordinario = async () => {
        if (!cargoTitulo.trim()) {
            ResiAlert.warning('Título Obligatorio', 'Escribe el nombre de la reparación o servicio (ej: Reparación Motor del Portón).');
            return;
        }
        const montoNum = parseFloat(cargoMonto);
        if (!Number.isFinite(montoNum) || montoNum <= 0) {
            ResiAlert.warning('Monto Inválido', 'Ingresa un monto mayor a RD$ 0.00.');
            return;
        }
        if (unidadesImpactadasPreview <= 0) {
            ResiAlert.warning('Sin Unidades Seleccionadas', 'Selecciona al menos una torre o apartamento para aplicar este cargo.');
            return;
        }

        setGuardandoCargo(true);
        try {
            const payload = {
                idResidencial,
                titulo: cargoTitulo.trim(),
                descripcion: cargoDesc.trim(),
                categoria: cargoCategoria,
                modoCalculo: cargoModo,
                monto: montoNum,
                alcance: cargoAlcance,
                filtroAlcance: cargoAlcance === 'TORRE' ? cargoTorreSel : undefined,
                aptos: cargoAlcance === 'APARTAMENTOS' ? cargoAptosSel : undefined,
                responsablePago: cargoResponsable,
                fechaLimite: cargoFechaLimite.trim() || undefined,
                soporteImgBase64: extraerBase64Nuevo(cargoSoporteUri),
            };

            const res = await fetch(`${API_BASE}/cargos-extraordinarios`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setModalCargoVisible(false);
                setFiltroEstado('CARGOS');
                await cargarDatos();
                ResiAlert.success(
                    'Cargo / Servicio Emitido',
                    `Se creó "${cargoTitulo.trim()}" para ${unidadesImpactadasPreview} unidad(es) por RD$ ${calculoPreview.porUnidad.toLocaleString('en-US', { minimumFractionDigits: 2 })} c/u. Todos los responsables fueron notificados.`
                );
            } else {
                const errData = await res.json().catch(() => null);
                ResiAlert.error('No se pudo crear', errData?.message || 'El servidor rechazó el cargo extraordinario.');
            }
        } catch (error) {
            console.error('Error creando cargo:', error);
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoCargo(false);
        }
    };

    const confirmarEliminarCargo = (resumen: CargoResumen) => {
        const tienePagos = Number(resumen.totalRecaudado || 0) > 0;
        ResiAlert.confirm({
            titulo: tienePagos ? '¿Cancelar este Cargo?' : '¿Eliminar Cargo Definitivamente?',
            mensaje: tienePagos
                ? `"${resumen.cargo.titulo}" tiene RD$ ${Number(resumen.totalRecaudado).toLocaleString()} recaudados. Se marcará como CANCELADO (y las unidades no pagadas dejarán de aparecer pendientes). Si deseas borrarlo por completo, elimina primero su pago en Historial.`
                : `Se eliminará permanentemente "${resumen.cargo.titulo}" sin afectar ningún balance de mantenimiento.`,
            textoConfirmar: tienePagos ? 'Sí, Cancelar' : 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_BASE}/cargos-extraordinarios/${resumen.cargo.id}`, {
                        method: 'DELETE',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;
                    if (res.ok) {
                        await cargarDatos();
                        ResiAlert.toast(tienePagos ? 'Cargo marcado como cancelado' : 'Cargo eliminado definitivamente', 'INFO');
                    }
                } catch (e) {
                    ResiAlert.error('Error', 'No se pudo procesar la eliminación.');
                }
            },
        });
    };

    const seleccionarImagenGenerica = async (onSelect: (uri: string) => void) => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*';
            input.onchange = (e: any) => {
                const file = e.target?.files?.[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = () => onSelect(reader.result as string);
                    reader.readAsDataURL(file);
                }
            };
            input.click();
        } else {
            const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!permissionResult.granted) {
                ResiAlert.warning('Permiso Requerido', 'Necesitamos acceso a tus fotos para adjuntar la imagen.');
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsEditing: true,
                quality: 0.7,
                base64: true,
            });

            if (!result.canceled && result.assets && result.assets[0].base64) {
                onSelect(`data:image/jpeg;base64,${result.assets[0].base64}`);
                ResiAlert.toast('Imagen adjuntada con éxito', 'SUCCESS');
            }
        }
    };

    const toggleAptoCargo = (apto: string) => {
        setCargoAptosSel((prev) =>
            prev.includes(apto) ? prev.filter((x) => x !== apto) : [...prev, apto]
        );
    };

    const pagosPendientes = useMemo(
        () => pagos.filter((p) => p.estado === 'PENDIENTE_VALIDACION'),
        [pagos]
    );
    const historialPagos = useMemo(
        () => pagos.filter((p) => p.estado !== 'PENDIENTE_VALIDACION'),
        [pagos]
    );

    const listaFiltrada = useMemo(() => {
        const base = filtroEstado === 'PENDIENTES' ? pagosPendientes : historialPagos;
        const q = busqueda.trim().toLowerCase();
        if (!q) return base;

        return base.filter((p) => {
            const propInfo = getPropInfo(p.idPropietario).toLowerCase();
            const concepto = String(p.concepto || '').toLowerCase();
            const fecha = String(p.fechaPago || '').toLowerCase();
            const montoStr = String(p.monto || '');
            const tipoStr = String(p.tipoCuenta || '').toLowerCase();
            const grupoStr = String(p.grupoPago || '').toLowerCase();
            return (
                propInfo.includes(q) ||
                concepto.includes(q) ||
                fecha.includes(q) ||
                montoStr.includes(q) ||
                tipoStr.includes(q) ||
                grupoStr.includes(q)
            );
        });
    }, [filtroEstado, pagosPendientes, historialPagos, busqueda, mapaPropietarios]);

    const cargosFiltrados = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        if (!q) return cargosResumen;
        return cargosResumen.filter(
            (c) =>
                String(c.cargo.titulo || '').toLowerCase().includes(q) ||
                String(c.cargo.categoria || '').toLowerCase().includes(q) ||
                String(c.cargo.descripcion || '').toLowerCase().includes(q)
        );
    }, [cargosResumen, busqueda]);

    const totalPaginas = Math.max(1, Math.ceil(listaFiltrada.length / ITEMS_POR_PAGINA));
    const paginaSegura = Math.min(paginaActual, totalPaginas);

    const pagosPaginados = useMemo(() => {
        const inicio = (paginaSegura - 1) * ITEMS_POR_PAGINA;
        return listaFiltrada.slice(inicio, inicio + ITEMS_POR_PAGINA);
    }, [listaFiltrada, paginaSegura]);

    const bottomSafeModal = Platform.OS === 'android' ? Math.max(insets.bottom + 20, 44) : Math.max(insets.bottom, 20);
    const uriVisor = soporteEnVisor ? soporteEnVisor.url : resolverUrlImagen(pagoEnVisor?.comprobanteUrl);

    return (
        <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
                <View style={{ flex: 1, minWidth: 220 }}>
                    <Text style={[styles.pageTitle, { color: colors.text }]}>Validación Financiera & Servicios</Text>
                    <Text style={[styles.pageSub, { color: colors.subText }]}>
                        Valida comprobantes, divide transferencias, exporta vouchers PDF o cobra servicios externos
                    </Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <TouchableOpacity
                        style={[styles.newBtn, { backgroundColor: '#1E293B' }]}
                        onPress={abrirModalExportarPdf}
                    >
                        <Feather name="file-text" size={15} color="#FFFFFF" />
                        <Text style={styles.newBtnText}>Vouchers PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.newBtn, { backgroundColor: '#6D28D9' }]}
                        onPress={abrirModalNuevoSplit}
                    >
                        <Feather name="git-branch" size={15} color="#FFFFFF" />
                        <Text style={styles.newBtnText}>Pago Dividido</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.newBtn, { backgroundColor: '#0F766E' }]}
                        onPress={abrirModalNuevoCargo}
                    >
                        <Feather name="tool" size={15} color="#FFFFFF" />
                        <Text style={styles.newBtnText}>Nuevo Cargo</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.newBtn, { backgroundColor: colors.primary }]} onPress={abrirModalNuevoManual}>
                        <Feather name="plus-circle" size={15} color="#FFFFFF" />
                        <Text style={styles.newBtnText}>Pago Manual</Text>
                    </TouchableOpacity>
                </View>
            </View>

            <View style={styles.tabsRow}>
                <TouchableOpacity
                    style={[
                        styles.tabBtn,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        filtroEstado === 'PENDIENTES' && { backgroundColor: colors.text, borderColor: colors.text },
                    ]}
                    onPress={() => setFiltroEstado('PENDIENTES')}
                >
                    <Text
                        style={[
                            styles.tabText,
                            { color: colors.subText },
                            filtroEstado === 'PENDIENTES' && { color: colors.bg },
                        ]}
                    >
                        Por Validar ({pagosPendientes.length})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[
                        styles.tabBtn,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        filtroEstado === 'HISTORIAL' && { backgroundColor: colors.text, borderColor: colors.text },
                    ]}
                    onPress={() => setFiltroEstado('HISTORIAL')}
                >
                    <Text
                        style={[
                            styles.tabText,
                            { color: colors.subText },
                            filtroEstado === 'HISTORIAL' && { color: colors.bg },
                        ]}
                    >
                        Historial ({historialPagos.length})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[
                        styles.tabBtn,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        filtroEstado === 'CARGOS' && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                    ]}
                    onPress={() => setFiltroEstado('CARGOS')}
                >
                    <Text
                        style={[
                            styles.tabText,
                            { color: colors.subText },
                            filtroEstado === 'CARGOS' && { color: '#FFFFFF' },
                        ]}
                    >
                        Servicios / Reparaciones ({cargosResumen.length})
                    </Text>
                </TouchableOpacity>
            </View>

            {/* BUSCADOR */}
            <View style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Feather name="search" size={16} color={colors.subText} />
                <TextInput
                    style={[styles.searchInput, { color: colors.text }]}
                    placeholder={
                        filtroEstado === 'CARGOS'
                            ? 'Buscar reparación o servicio por título o categoría...'
                            : 'Filtrar pagos por apartamento, propietario, fecha, grupo o concepto...'
                    }
                    placeholderTextColor={colors.subText}
                    value={busqueda}
                    onChangeText={setBusqueda}
                />
                {busqueda.length > 0 && (
                    <TouchableOpacity onPress={() => setBusqueda('')}>
                        <Feather name="x-circle" size={16} color={colors.subText} />
                    </TouchableOpacity>
                )}
            </View>

            {/* VISTA 1: SERVICIOS / REPARACIONES */}
            {filtroEstado === 'CARGOS' ? (
                cargando ? (
                    <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
                ) : cargosFiltrados.length === 0 ? (
                    <View style={[styles.emptyCargoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <Feather name="tool" size={34} color={colors.subText} />
                        <Text style={[styles.emptyCargoTitle, { color: colors.text }]}>
                            No hay reparaciones ni servicios externos creados
                        </Text>
                        <Text style={[styles.emptyCargoSub, { color: colors.subText }]}>
                            Crea un cargo para reparar un motor, portón o servicio puntual sin afectar la cuota mensual de mantenimiento.
                        </Text>
                        <TouchableOpacity
                            style={[styles.newBtn, { backgroundColor: '#0F766E', marginTop: 14 }]}
                            onPress={abrirModalNuevoCargo}
                        >
                            <Feather name="plus" size={16} color="#FFFFFF" />
                            <Text style={styles.newBtnText}>Crear Primer Cargo</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={{ gap: 14 }}>
                        {cargosFiltrados.map((item) => {
                            const c = item.cargo;
                            const totalMeta = Number(c.montoTotal || 0);
                            const recaudado = Number(item.totalRecaudado || 0);
                            const porcentaje = totalMeta > 0 ? Math.min(100, Math.round((recaudado / totalMeta) * 100)) : 0;
                            const expandido = cargoExpandidoId === c.id;
                            const esCancelado = c.estado === 'CANCELADO';
                            const esCompletado = c.estado === 'COMPLETADO';
                            const puedeBorrarOCancelar = !esCancelado || recaudado <= 0;

                            return (
                                <View
                                    key={c.id}
                                    style={[
                                        styles.pagoCard,
                                        { backgroundColor: colors.card, borderColor: colors.border },
                                        esCancelado && { opacity: 0.72 },
                                    ]}
                                >
                                    <View style={[styles.pagoHeader, { borderBottomColor: colors.inputBg }]}>
                                        <View style={{ flex: 1 }}>
                                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                                                <View style={[styles.typeBadge, { backgroundColor: '#0F766E20' }]}>
                                                    <Text style={[styles.typeBadgeTxt, { color: '#0F766E' }]}>
                                                        {c.categoria}
                                                    </Text>
                                                </View>
                                                <View style={[styles.typeBadge, { backgroundColor: colors.primarySoft }]}>
                                                    <Text style={[styles.typeBadgeTxt, { color: colors.primary }]}>
                                                        {c.modoCalculo === 'MONTO_FIJO_UNIDAD' ? 'FIJO / UNIDAD' : 'TOTAL DIVIDIDO'}
                                                    </Text>
                                                </View>
                                                <View style={[styles.typeBadge, { backgroundColor: colors.inputBg }]}>
                                                    <Text style={[styles.typeBadgeTxt, { color: colors.subText }]}>
                                                        Paga: {c.responsablePago}
                                                    </Text>
                                                </View>
                                            </View>
                                            <Text style={[styles.pagoApto, { color: colors.text }]}>{c.titulo}</Text>
                                            {c.descripcion ? (
                                                <Text style={[styles.pagoFecha, { color: colors.subText }]}>{c.descripcion}</Text>
                                            ) : null}
                                            <Text style={[styles.pagoFecha, { color: colors.subText }]}>
                                                Alcance: {c.alcance}{c.filtroAlcance ? ` (${c.filtroAlcance})` : ''} • {item.totalUnidades} unidad(es) x RD$ {Number(c.montoPorUnidad || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                                {c.fechaLimite ? ` • Límite: ${c.fechaLimite}` : ''}
                                            </Text>
                                        </View>
                                        <View
                                            style={[
                                                styles.badge,
                                                esCompletado
                                                    ? { backgroundColor: colors.successBg }
                                                    : esCancelado
                                                        ? { backgroundColor: colors.dangerBg }
                                                        : { backgroundColor: colors.primarySoft },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.badgeText,
                                                    esCompletado
                                                        ? { color: colors.success }
                                                        : esCancelado
                                                            ? { color: colors.danger }
                                                            : { color: colors.primary },
                                                ]}
                                            >
                                                {c.estado}
                                            </Text>
                                        </View>
                                    </View>

                                    <View style={{ marginBottom: 12 }}>
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                                            <Text style={[styles.progressLabel, { color: colors.text }]}>
                                                Recaudado: RD$ {recaudado.toLocaleString('en-US', { minimumFractionDigits: 2 })} de RD$ {totalMeta.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                            </Text>
                                            <Text style={[styles.progressPct, { color: porcentaje >= 100 ? colors.success : colors.primary }]}>
                                                {porcentaje}% ({item.unidadesPagadas}/{item.totalUnidades})
                                            </Text>
                                        </View>
                                        <View style={[styles.progressTrack, { backgroundColor: colors.inputBg }]}>
                                            <View
                                                style={[
                                                    styles.progressFill,
                                                    {
                                                        width: `${porcentaje}%`,
                                                        backgroundColor: porcentaje >= 100 ? colors.success : '#0F766E',
                                                    },
                                                ]}
                                            />
                                        </View>
                                        {item.unidadesEnRevision > 0 && (
                                            <Text style={{ fontSize: 11, color: colors.warning, fontWeight: '700', marginTop: 4 }}>
                                                ⏳ {item.unidadesEnRevision} unidad(es) tienen comprobante en revisión
                                            </Text>
                                        )}
                                    </View>

                                    <View style={[styles.accionesRow, { borderTopColor: colors.inputBg, marginTop: 4 }]}>
                                        <TouchableOpacity
                                            style={[styles.editPagoBtn, { backgroundColor: colors.inputBg, borderColor: colors.border, flex: 1 }]}
                                            onPress={() => setCargoExpandidoId(expandido ? null : c.id)}
                                        >
                                            <Feather name={expandido ? 'chevron-up' : 'users'} size={14} color={colors.text} />
                                            <Text style={[styles.editPagoBtnText, { color: colors.text }]}>
                                                {expandido ? 'Ocultar Unidades' : `Ver Desglose (${item.totalUnidades})`}
                                            </Text>
                                        </TouchableOpacity>

                                        {c.soporteUrl && (
                                            <TouchableOpacity
                                                style={[styles.editPagoBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }]}
                                                onPress={() => abrirVisorSoporteCargo(c)}
                                            >
                                                <Feather name="image" size={14} color={colors.primary} />
                                                <Text style={[styles.editPagoBtnText, { color: colors.primary }]}>Cotización</Text>
                                            </TouchableOpacity>
                                        )}

                                        {puedeBorrarOCancelar && (
                                            <TouchableOpacity
                                                style={[styles.editPagoBtn, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBg }]}
                                                onPress={() => confirmarEliminarCargo(item)}
                                            >
                                                <Feather name="trash-2" size={14} color={colors.danger} />
                                            </TouchableOpacity>
                                        )}
                                    </View>

                                    {expandido && (
                                        <View style={[styles.unitsBreakdownBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                            {item.unidades.map((u) => {
                                                const est = String(u.estado || 'PENDIENTE').toUpperCase();
                                                const puedeCobrar = !esCancelado && est !== 'PAGADO' && est !== 'EXONERADO' && est !== 'CANCELADO';
                                                const colorEst =
                                                    est === 'PAGADO'
                                                        ? colors.success
                                                        : est === 'EN_REVISION'
                                                            ? colors.warning
                                                            : est === 'CANCELADO'
                                                                ? colors.subText
                                                                : colors.danger;
                                                return (
                                                    <View
                                                        key={u.id}
                                                        style={[styles.unitRow, { borderBottomColor: colors.border }]}
                                                    >
                                                        <View style={{ flex: 1, paddingRight: 8 }}>
                                                            <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                                                                Apto {u.apto} • {u.nombreTitular || 'Titular'}
                                                            </Text>
                                                            <Text style={{ fontSize: 11, color: colors.subText }}>
                                                                Pagado: RD$ {Number(u.montoPagado || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} / RD$ {Number(u.montoAsignado || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                                            </Text>
                                                        </View>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                                            <Text style={{ fontSize: 10, fontWeight: '800', color: colorEst }}>
                                                                {est.replace('_', ' ')}
                                                            </Text>
                                                            {puedeCobrar && (
                                                                <TouchableOpacity
                                                                    style={styles.cobrarUnitBtn}
                                                                    onPress={() => abrirModalCobrarCargoUnidad(c, u)}
                                                                >
                                                                    <Feather name="plus" size={12} color="#FFFFFF" />
                                                                    <Text style={styles.cobrarUnitBtnTxt}>Cobrar</Text>
                                                                </TouchableOpacity>
                                                            )}
                                                        </View>
                                                    </View>
                                                );
                                            })}
                                        </View>
                                    )}
                                </View>
                            );
                        })}
                    </View>
                )
            ) : (
                <>
                    {listaFiltrada.length > ITEMS_POR_PAGINA && (
                        <View style={[styles.paginationBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Text style={[styles.paginationInfo, { color: colors.subText }]}>
                                Mostrando {(paginaSegura - 1) * ITEMS_POR_PAGINA + 1} -{' '}
                                {Math.min(paginaSegura * ITEMS_POR_PAGINA, listaFiltrada.length)} de {listaFiltrada.length}
                            </Text>
                            <View style={styles.paginationBtns}>
                                <TouchableOpacity
                                    style={[
                                        styles.pageBtn,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                        paginaSegura <= 1 && { opacity: 0.4 },
                                    ]}
                                    disabled={paginaSegura <= 1}
                                    onPress={() => setPaginaActual((p) => Math.max(1, p - 1))}
                                >
                                    <Feather name="chevron-left" size={16} color={colors.text} />
                                    <Text style={[styles.pageBtnText, { color: colors.text }]}>Anterior</Text>
                                </TouchableOpacity>

                                <View style={[styles.pageBadge, { backgroundColor: colors.primarySoft }]}>
                                    <Text style={[styles.pageBadgeText, { color: colors.primary }]}>
                                        Pág. {paginaSegura} / {totalPaginas}
                                    </Text>
                                </View>

                                <TouchableOpacity
                                    style={[
                                        styles.pageBtn,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                        paginaSegura >= totalPaginas && { opacity: 0.4 },
                                    ]}
                                    disabled={paginaSegura >= totalPaginas}
                                    onPress={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                                >
                                    <Text style={[styles.pageBtnText, { color: colors.text }]}>Siguiente</Text>
                                    <Feather name="chevron-right" size={16} color={colors.text} />
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}

                    {cargando ? (
                        <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
                    ) : (
                        <View style={{ gap: 14 }}>
                            {pagosPaginados.length === 0 ? (
                                <Text style={[styles.emptyText, { color: colors.subText }]}>No hay pagos en esta categoría.</Text>
                            ) : (
                                pagosPaginados.map((p) => {
                                    const urlVoucher = resolverUrlImagen(p.comprobanteUrl);
                                    const tieneVoucher = Boolean(urlVoucher);
                                    const mostrarMiniaturaDirecta = filtroEstado === 'PENDIENTES' && tieneVoucher;
                                    const balanceInfo = getPropBalanceInfo(p.idPropietario);
                                    const esExtra = p.tipoCuenta === 'EXTRAORDINARIO';
                                    const esGas = p.tipoCuenta === 'GAS';
                                    const cantGrupo = p.grupoPago ? conteoPorGrupoPago.get(p.grupoPago) || 1 : 0;

                                    return (
                                        <View key={p.id} style={[styles.pagoCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                            <View style={[styles.pagoHeader, { borderBottomColor: colors.inputBg }]}>
                                                <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginBottom: 3 }}>
                                                        <View
                                                            style={[
                                                                styles.typeBadge,
                                                                esExtra
                                                                    ? { backgroundColor: '#0F766E20' }
                                                                    : esGas
                                                                        ? { backgroundColor: colors.warningBg }
                                                                        : { backgroundColor: colors.primarySoft },
                                                            ]}
                                                        >
                                                            <Text
                                                                style={[
                                                                    styles.typeBadgeTxt,
                                                                    esExtra
                                                                        ? { color: '#0F766E' }
                                                                        : esGas
                                                                            ? { color: colors.warning }
                                                                            : { color: colors.primary },
                                                                ]}
                                                            >
                                                                {esExtra ? 'SERVICIO / REP.' : esGas ? 'GAS GLP' : 'MANTENIMIENTO'}
                                                            </Text>
                                                        </View>

                                                        {p.grupoPago ? (
                                                            <View style={[styles.typeBadge, { backgroundColor: '#6D28D920', flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                                                                <Feather name="git-branch" size={10} color="#7C3AED" />
                                                                <Text style={[styles.typeBadgeTxt, { color: '#7C3AED' }]}>
                                                                    DIVIDIDO ({cantGrupo})
                                                                    {p.montoTransferencia ? ` • Total RD$ ${p.montoTransferencia.toLocaleString()}` : ''}
                                                                </Text>
                                                            </View>
                                                        ) : null}
                                                    </View>
                                                    <Text style={[styles.pagoApto, { color: colors.text }]}>{getPropInfo(p.idPropietario)}</Text>
                                                    <Text style={[styles.pagoFecha, { color: colors.subText }]}>
                                                        Fecha: {p.fechaPago?.split('T')[0] || 'Sin fecha'}
                                                        {balanceInfo && !esExtra ? `  •  ${balanceInfo}` : ''}
                                                    </Text>
                                                </View>
                                                <View
                                                    style={[
                                                        styles.badge,
                                                        p.estado === 'APROBADO'
                                                            ? { backgroundColor: colors.successBg }
                                                            : p.estado === 'RECHAZADO'
                                                                ? { backgroundColor: colors.dangerBg }
                                                                : { backgroundColor: colors.warningBg },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.badgeText,
                                                            p.estado === 'APROBADO'
                                                                ? { color: colors.success }
                                                                : p.estado === 'RECHAZADO'
                                                                    ? { color: colors.danger }
                                                                    : { color: colors.warning },
                                                        ]}
                                                    >
                                                        {p.estado.replace('_', ' ')}
                                                    </Text>
                                                </View>
                                            </View>

                                            <View style={styles.pagoDetalles}>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={[styles.lbl, { color: colors.subText }]}>Monto</Text>
                                                    <Text style={[styles.valAmount, { color: colors.success }]}>RD$ {p.monto.toLocaleString()}</Text>
                                                </View>
                                                <View style={{ flex: 1 }}>
                                                    <Text style={[styles.lbl, { color: colors.subText }]}>Método</Text>
                                                    <Text style={[styles.valText, { color: colors.text }]}>{p.metodoPago}</Text>
                                                </View>
                                                <View style={{ flex: 1.5 }}>
                                                    <Text style={[styles.lbl, { color: colors.subText }]}>Concepto</Text>
                                                    <Text style={[styles.valText, { color: colors.text }]}>{p.concepto}</Text>
                                                </View>
                                            </View>

                                            {tieneVoucher && (
                                                <View style={[styles.voucherCont, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                                    <View style={styles.voucherHeaderRow}>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                            <Feather name="image" size={14} color={colors.primary} />
                                                            <Text style={[styles.lbl, { color: colors.text, marginBottom: 0 }]}>
                                                                Comprobante Adjunto
                                                            </Text>
                                                        </View>
                                                        <TouchableOpacity
                                                            style={[styles.zoomBtn, { backgroundColor: colors.primarySoft }]}
                                                            onPress={() => abrirVisorPantallaGrande(p)}
                                                        >
                                                            <Feather name="maximize-2" size={13} color={colors.primary} />
                                                            <Text style={[styles.zoomBtnText, { color: colors.primary }]}>
                                                                Ver Voucher Completo
                                                            </Text>
                                                        </TouchableOpacity>
                                                    </View>

                                                    {mostrarMiniaturaDirecta && urlVoucher ? (
                                                        <TouchableOpacity activeOpacity={0.85} onPress={() => abrirVisorPantallaGrande(p)}>
                                                            <Image
                                                                source={{ uri: urlVoucher }}
                                                                style={styles.voucherThumb}
                                                                resizeMode="cover"
                                                            />
                                                        </TouchableOpacity>
                                                    ) : null}
                                                </View>
                                            )}

                                            <View style={[styles.accionesRow, { borderTopColor: colors.inputBg }]}>
                                                {p.estado === 'PENDIENTE_VALIDACION' && (
                                                    <>
                                                        <TouchableOpacity
                                                            style={[styles.actionBtn, { backgroundColor: colors.success }]}
                                                            onPress={() => cambiarEstadoPago(p.id, 'APROBADO')}
                                                        >
                                                            <Feather name="check" size={16} color="#FFFFFF" />
                                                            <Text style={styles.actionBtnText}>
                                                                {esExtra ? 'Aprobar Cargo' : 'Aprobar e Inyectar'}
                                                            </Text>
                                                        </TouchableOpacity>

                                                        <TouchableOpacity
                                                            style={[styles.actionBtn, { backgroundColor: colors.danger, flex: 0.45 }]}
                                                            onPress={() => cambiarEstadoPago(p.id, 'RECHAZADO')}
                                                        >
                                                            <Feather name="x" size={16} color="#FFFFFF" />
                                                            <Text style={styles.actionBtnText}>Rechazar</Text>
                                                        </TouchableOpacity>
                                                    </>
                                                )}

                                                <TouchableOpacity
                                                    style={[styles.editPagoBtn, { backgroundColor: '#6D28D918', borderColor: '#6D28D940' }]}
                                                    onPress={() => abrirModalDividirExistente(p)}
                                                >
                                                    <Feather name="git-branch" size={15} color="#7C3AED" />
                                                    <Text style={[styles.editPagoBtnText, { color: '#7C3AED' }]}>Dividir</Text>
                                                </TouchableOpacity>

                                                <TouchableOpacity
                                                    style={[styles.editPagoBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, flex: p.estado === 'PENDIENTE_VALIDACION' ? 0 : 1 }]}
                                                    onPress={() => abrirModalEditarPago(p)}
                                                >
                                                    <Feather name="edit-3" size={15} color={colors.primary} />
                                                    <Text style={[styles.editPagoBtnText, { color: colors.primary }]}>Modificar / Clasificar</Text>
                                                </TouchableOpacity>

                                                <TouchableOpacity
                                                    style={[styles.editPagoBtn, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBg }]}
                                                    onPress={() => eliminarPagoAdmin(p)}
                                                >
                                                    <Feather name="trash-2" size={15} color={colors.danger} />
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    );
                                })
                            )}

                            {listaFiltrada.length > ITEMS_POR_PAGINA && (
                                <View style={[styles.paginationBar, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 6 }]}>
                                    <TouchableOpacity
                                        style={[
                                            styles.pageBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            paginaSegura <= 1 && { opacity: 0.4 },
                                        ]}
                                        disabled={paginaSegura <= 1}
                                        onPress={() => setPaginaActual((p) => Math.max(1, p - 1))}
                                    >
                                        <Feather name="chevron-left" size={16} color={colors.text} />
                                        <Text style={[styles.pageBtnText, { color: colors.text }]}>Página Anterior</Text>
                                    </TouchableOpacity>

                                    <Text style={[styles.paginationInfo, { color: colors.text, fontWeight: '800' }]}>
                                        {paginaSegura} de {totalPaginas}
                                    </Text>

                                    <TouchableOpacity
                                        style={[
                                            styles.pageBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            paginaSegura >= totalPaginas && { opacity: 0.4 },
                                        ]}
                                        disabled={paginaSegura >= totalPaginas}
                                        onPress={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                                    >
                                        <Text style={[styles.pageBtnText, { color: colors.text }]}>Página Siguiente</Text>
                                        <Feather name="chevron-right" size={16} color={colors.text} />
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                    )}
                </>
            )}

            {/* ========================================================================
                FASE 1: MODAL TRANSFERENCIA DIVIDIDA (1 VOUCHER -> N CONCEPTOS)
               ======================================================================== */}
            {modalSplitVisible && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setModalSplitVisible(false)}
                >
                    <View style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]}>
                        <View style={[styles.modalCard, { backgroundColor: colors.card, maxWidth: 560 }]}>
                            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                <View style={styles.modalHeaderRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            {pagoADividir
                                                ? `Dividir Transferencia #${pagoADividir.id}`
                                                : 'Registrar Transferencia Dividida'}
                                        </Text>
                                        <Text style={[styles.modalSub, { color: colors.subText }]}>
                                            Reparte 1 sola transferencia y 1 solo voucher entre Mantenimiento, Servicios Extraordinarios y Gas GLP.
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={() => setModalSplitVisible(false)}>
                                        <Feather name="x" size={20} color={colors.subText} />
                                    </TouchableOpacity>
                                </View>

                                {/* Propietario */}
                                <Text style={[styles.label, { color: colors.text }]}>Propietario / Unidad *</Text>
                                <View style={{ zIndex: 10, marginBottom: 14 }}>
                                    <TouchableOpacity
                                        style={[styles.dropdownBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                        onPress={() => setSplitDropdownAbierto(!splitDropdownAbierto)}
                                    >
                                        <Text style={{ color: splitPropId ? colors.text : colors.subText, fontWeight: '600' }}>
                                            {splitPropId ? getPropInfo(splitPropId) : 'Seleccione una unidad...'}
                                        </Text>
                                        <Ionicons name="caret-down" size={16} color={colors.subText} />
                                    </TouchableOpacity>
                                    {splitDropdownAbierto && (
                                        <View style={[styles.dropdownList, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                            <ScrollView nestedScrollEnabled style={{ maxHeight: 160 }}>
                                                {propietarios.map((prop) => (
                                                    <TouchableOpacity
                                                        key={prop.id}
                                                        style={[styles.dropdownItem, { borderBottomColor: colors.inputBg }]}
                                                        onPress={() => {
                                                            setSplitPropId(prop.id);
                                                            setSplitPartidas((prev) =>
                                                                prev.map((it) => ({ ...it, idCargoUnidad: null }))
                                                            );
                                                            setSplitDropdownAbierto(false);
                                                        }}
                                                    >
                                                        <Text style={[styles.dropdownItemText, { color: colors.text }]}>
                                                            Apto {prop.apto} - {prop.nombre}
                                                        </Text>
                                                        <Text style={[styles.dropdownItemSub, { color: colors.subText }]}>
                                                            Balance actual: RD$ {Number(prop.balance ?? 0).toLocaleString()}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </ScrollView>
                                        </View>
                                    )}
                                </View>

                                {/* Monto total del voucher + Método */}
                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Total Transferencia (RD$)</Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            keyboardType="numeric"
                                            value={splitMontoTotal}
                                            onChangeText={setSplitMontoTotal}
                                            placeholder="Ej: 6075"
                                            placeholderTextColor={colors.subText}
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Método</Text>
                                        <View style={{ flexDirection: 'row', gap: 4 }}>
                                            <TouchableOpacity
                                                style={[styles.metodoBtn, { backgroundColor: colors.inputBg }, splitMetodo === 'TRANSFERENCIA' && { backgroundColor: colors.text }]}
                                                onPress={() => setSplitMetodo('TRANSFERENCIA')}
                                            >
                                                <Text style={[styles.metodoText, { color: colors.subText }, splitMetodo === 'TRANSFERENCIA' && { color: colors.bg }]}>
                                                    Transf.
                                                </Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[styles.metodoBtn, { backgroundColor: colors.inputBg }, splitMetodo === 'EFECTIVO' && { backgroundColor: colors.text }]}
                                                onPress={() => setSplitMetodo('EFECTIVO')}
                                            >
                                                <Text style={[styles.metodoText, { color: colors.subText }, splitMetodo === 'EFECTIVO' && { color: colors.bg }]}>
                                                    Efectivo
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                </View>

                                {/* Estado */}
                                <Text style={[styles.label, { color: colors.text }]}>Estado al guardar</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {(
                                        [
                                            { id: 'APROBADO', label: '✓ Aprobado' },
                                            { id: 'PENDIENTE_VALIDACION', label: '⏳ Pendiente' },
                                            { id: 'RECHAZADO', label: '✕ Rechazado' },
                                        ] as const
                                    ).map((est) => (
                                        <TouchableOpacity
                                            key={est.id}
                                            style={[
                                                styles.estadoOptionBtn,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                splitEstado === est.id && { backgroundColor: colors.text, borderColor: colors.text },
                                            ]}
                                            onPress={() => setSplitEstado(est.id)}
                                        >
                                            <Text style={[styles.estadoOptionText, { color: colors.subText }, splitEstado === est.id && { color: colors.bg }]}>
                                                {est.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                {/* Banner de Cuadre en Vivo */}
                                <View
                                    style={[
                                        styles.calcPreviewBox,
                                        {
                                            backgroundColor: resumenSplit.cuadraExacto ? colors.successBg : colors.warningBg,
                                            borderColor: resumenSplit.cuadraExacto ? colors.success : colors.warning,
                                        },
                                    ]}
                                >
                                    <Text
                                        style={{
                                            fontSize: 11,
                                            fontWeight: '900',
                                            color: resumenSplit.cuadraExacto ? colors.success : colors.warning,
                                        }}
                                    >
                                        {resumenSplit.cuadraExacto ? '✓ CUADRE EXACTO' : '⚠ FALTA CUADRAR EL TOTAL'}
                                    </Text>

                                    <Text
                                        style={{
                                            fontSize: 15,
                                            fontWeight: '900',
                                            color: colors.text,
                                            marginTop: 4,
                                        }}
                                    >
                                        {formatRD(resumenSplit.sumaPartidas)}
                                        {resumenSplit.tieneObjetivo ? ` / ${formatRD(resumenSplit.totalObjetivo)}` : ''}
                                    </Text>

                                    {resumenSplit.tieneObjetivo && !resumenSplit.cuadraExacto && (
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text, marginTop: 4 }}>
                                            {resumenSplit.diferencia > 0
                                                ? `Faltan ${formatRD(resumenSplit.diferencia)} por asignar a una partida.`
                                                : `Te pasaste por ${formatRD(Math.abs(resumenSplit.diferencia))} respecto al total del voucher.`}
                                        </Text>
                                    )}
                                </View>

                                {/* Partidas Dinámicas */}
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                    <Text style={[styles.label, { color: colors.text, marginBottom: 0 }]}>
                                        Partidas / Conceptos ({splitPartidas.length})
                                    </Text>
                                    <TouchableOpacity
                                        style={[styles.addPartidaBtn, { backgroundColor: '#6D28D920', borderColor: '#7C3AED' }]}
                                        onPress={agregarPartidaSplit}
                                    >
                                        <Feather name="plus" size={13} color="#7C3AED" />
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: '#7C3AED' }}>Agregar Partida</Text>
                                    </TouchableOpacity>
                                </View>

                                <View style={{ gap: 10, marginBottom: 14 }}>
                                    {splitPartidas.map((part, idx) => (
                                        <View
                                            key={part.uid}
                                            style={[
                                                styles.splitPartCard,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            ]}
                                        >
                                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                                    Partida #{idx + 1}
                                                </Text>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    {resumenSplit.tieneObjetivo && resumenSplit.diferencia > 0.01 && (
                                                        <TouchableOpacity
                                                            style={[styles.miniFillBtn, { backgroundColor: colors.primarySoft }]}
                                                            onPress={() => asignarRestanteAPartida(part.uid)}
                                                        >
                                                            <Text style={{ fontSize: 10, fontWeight: '800', color: colors.primary }}>
                                                                + Restante
                                                            </Text>
                                                        </TouchableOpacity>
                                                    )}
                                                    <TouchableOpacity
                                                        onPress={() => eliminarPartidaSplit(part.uid)}
                                                        style={{ padding: 4 }}
                                                    >
                                                        <Feather name="trash-2" size={14} color={colors.danger} />
                                                    </TouchableOpacity>
                                                </View>
                                            </View>

                                            <View style={[styles.estadoSelectorRow, { marginBottom: 10 }]}>
                                                {([
                                                    { id: 'MANTENIMIENTO', label: 'Mantenimiento' },
                                                    { id: 'EXTRAORDINARIO', label: 'Servicio / Rep.' },
                                                    { id: 'GAS', label: 'Gas GLP' },
                                                ] as const).map((tc) => (
                                                    <TouchableOpacity
                                                        key={tc.id}
                                                        style={[
                                                            styles.estadoOptionBtn,
                                                            { backgroundColor: colors.card, borderColor: colors.border, paddingVertical: 8 },
                                                            part.tipoCuenta === tc.id && {
                                                                backgroundColor: tc.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                                                borderColor: tc.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                                            },
                                                        ]}
                                                        onPress={() =>
                                                            actualizarPartidaSplit(part.uid, {
                                                                tipoCuenta: tc.id,
                                                                idCargoUnidad: tc.id === 'EXTRAORDINARIO' ? part.idCargoUnidad : null,
                                                            })
                                                        }
                                                    >
                                                        <Text
                                                            numberOfLines={1}
                                                            adjustsFontSizeToFit
                                                            style={[
                                                                styles.estadoOptionText,
                                                                { color: colors.subText },
                                                                part.tipoCuenta === tc.id && { color: '#FFFFFF' },
                                                            ]}
                                                        >
                                                            {tc.label}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>

                                            {part.tipoCuenta === 'EXTRAORDINARIO' && splitPropId && (
                                                <View style={{ marginBottom: 10 }}>
                                                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.subText, marginBottom: 5 }}>
                                                        Vincular a servicio / reparación (opcional):
                                                    </Text>
                                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                                        <TouchableOpacity
                                                            style={[
                                                                styles.aptoSelectChip,
                                                                { backgroundColor: colors.card, borderColor: colors.border, paddingVertical: 5 },
                                                                part.idCargoUnidad === null && { backgroundColor: '#0F766E20', borderColor: '#0F766E' },
                                                            ]}
                                                            onPress={() => actualizarPartidaSplit(part.uid, { idCargoUnidad: null })}
                                                        >
                                                            <Text style={{ fontSize: 10.5, fontWeight: '700', color: part.idCargoUnidad === null ? '#0F766E' : colors.subText }}>
                                                                Servicio general
                                                            </Text>
                                                        </TouchableOpacity>
                                                        {cargosDisponiblesParaSplit.map((cg) => {
                                                            const sel = part.idCargoUnidad === cg.idCargoUnidad;
                                                            return (
                                                                <TouchableOpacity
                                                                    key={cg.idCargoUnidad}
                                                                    style={[
                                                                        styles.aptoSelectChip,
                                                                        { backgroundColor: colors.card, borderColor: colors.border, paddingVertical: 5 },
                                                                        sel && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                                                                    ]}
                                                                    onPress={() => {
                                                                        const p = mapaPropietarios.get(splitPropId);
                                                                        actualizarPartidaSplit(part.uid, {
                                                                            idCargoUnidad: cg.idCargoUnidad,
                                                                            monto: cg.pendiente > 0 ? cg.pendiente.toFixed(2) : part.monto,
                                                                            concepto: `Pago ${cg.titulo}${p ? ` - Apto ${p.apto}` : ''}`,
                                                                        });
                                                                    }}
                                                                >
                                                                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: sel ? '#FFFFFF' : colors.text }}>
                                                                        {cg.titulo} {cg.pendiente > 0 ? `(RD$ ${cg.pendiente.toLocaleString()})` : '(Pagado)'}
                                                                    </Text>
                                                                </TouchableOpacity>
                                                            );
                                                        })}
                                                    </View>
                                                </View>
                                            )}

                                            <View style={{ flexDirection: 'row', gap: 8 }}>
                                                <View style={{ flex: 0.9 }}>
                                                    <TextInput
                                                        style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text, marginBottom: 0 }]}
                                                        keyboardType="numeric"
                                                        value={part.monto}
                                                        onChangeText={(txt) => actualizarPartidaSplit(part.uid, { monto: txt })}
                                                        placeholder="Monto RD$"
                                                        placeholderTextColor={colors.subText}
                                                    />
                                                </View>
                                                <View style={{ flex: 1.6 }}>
                                                    <TextInput
                                                        style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.text, marginBottom: 0 }]}
                                                        value={part.concepto}
                                                        onChangeText={(txt) => actualizarPartidaSplit(part.uid, { concepto: txt })}
                                                        placeholder="Concepto (ej: Regalo muchacho)"
                                                        placeholderTextColor={colors.subText}
                                                    />
                                                </View>
                                            </View>
                                        </View>
                                    ))}
                                </View>

                                {/* Comprobante único compartido */}
                                <TouchableOpacity
                                    style={[styles.uploadBtn, { backgroundColor: '#6D28D915', borderColor: '#7C3AED' }]}
                                    onPress={() => void seleccionarImagenGenerica(setSplitVoucher)}
                                >
                                    <Feather name="image" size={18} color="#7C3AED" />
                                    <Text style={[styles.uploadBtnText, { color: '#7C3AED' }]}>
                                        {splitVoucher
                                            ? 'Comprobante único listo (Cambiar imagen) ✓'
                                            : 'Adjuntar Comprobante / Voucher Único'}
                                    </Text>
                                </TouchableOpacity>

                                {splitVoucher && (
                                    <View style={[styles.previewBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <Image source={{ uri: splitVoucher }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                                        <TouchableOpacity
                                            style={[styles.removeVoucherX, { backgroundColor: colors.danger }]}
                                            onPress={() => setSplitVoucher(null)}
                                        >
                                            <Feather name="x" size={14} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    </View>
                                )}

                                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                                    <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalSplitVisible(false)}>
                                        <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancelar</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.saveBtn, { backgroundColor: '#6D28D9' }, guardandoSplit && { opacity: 0.7 }]}
                                        disabled={guardandoSplit}
                                        onPress={() => void guardarPagoDividido()}
                                    >
                                        <Text style={styles.saveBtnText}>
                                            {guardandoSplit
                                                ? 'Aplicando...'
                                                : pagoADividir
                                                    ? `Dividir en ${splitPartidas.length} Partidas`
                                                    : `Registrar ${splitPartidas.length} Partidas`}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            )}

            {/* ========================================================================
                FASE 2: MODAL EXPORTADOR PDF DE VOUCHERS ORGANIZADOS
               ======================================================================== */}
            {modalPdfVisible && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setModalPdfVisible(false)}
                >
                    <View style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]}>
                        <View style={[styles.modalCard, { backgroundColor: colors.card, maxWidth: 520 }]}>
                            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                <View style={styles.modalHeaderRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            Exportar Vouchers Organizados (PDF)
                                        </Text>
                                        <Text style={[styles.modalSub, { color: colors.subText }]}>
                                            Filtra por propietario, tipo de cuenta y fechas para generar un dossier profesional.
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={() => setModalPdfVisible(false)}>
                                        <Feather name="x" size={20} color={colors.subText} />
                                    </TouchableOpacity>
                                </View>

                                {/* Alcance Propietario */}
                                <Text style={[styles.label, { color: colors.text }]}>1. ¿De quién deseas los vouchers?</Text>
                                <View style={styles.estadoSelectorRow}>
                                    <TouchableOpacity
                                        style={[
                                            styles.estadoOptionBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            pdfAlcanceProp === 'TODOS' && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                        onPress={() => {
                                            setPdfAlcanceProp('TODOS');
                                            setPdfPropDropdown(false);
                                            setPdfNombreArchivo(generarNombreSugeridoPdf('TODOS', null));
                                        }}
                                    >
                                        <Text style={[styles.estadoOptionText, { color: colors.subText }, pdfAlcanceProp === 'TODOS' && { color: '#FFFFFF' }]}>
                                            Todos los Propietarios
                                        </Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[
                                            styles.estadoOptionBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            pdfAlcanceProp === 'UNO' && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                        onPress={() => {
                                            setPdfAlcanceProp('UNO');
                                            setPdfNombreArchivo(generarNombreSugeridoPdf('UNO', pdfPropId));
                                        }}
                                    >
                                        <Text style={[styles.estadoOptionText, { color: colors.subText }, pdfAlcanceProp === 'UNO' && { color: '#FFFFFF' }]}>
                                            Un Propietario Específico
                                        </Text>
                                    </TouchableOpacity>
                                </View>

                                {pdfAlcanceProp === 'UNO' && (
                                    <View style={{ zIndex: 10, marginBottom: 14 }}>
                                        <TouchableOpacity
                                            style={[styles.dropdownBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                            onPress={() => setPdfPropDropdown(!pdfPropDropdown)}
                                        >
                                            <Text style={{ color: pdfPropId ? colors.text : colors.subText, fontWeight: '600' }}>
                                                {pdfPropId ? getPropInfo(pdfPropId) : 'Seleccionar propietario...'}
                                            </Text>
                                            <Ionicons name="caret-down" size={16} color={colors.subText} />
                                        </TouchableOpacity>
                                        {pdfPropDropdown && (
                                            <View style={[styles.dropdownList, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                                <ScrollView nestedScrollEnabled style={{ maxHeight: 170 }}>
                                                    {propietarios.map((prop) => (
                                                        <TouchableOpacity
                                                            key={prop.id}
                                                            style={[styles.dropdownItem, { borderBottomColor: colors.inputBg }]}
                                                            onPress={() => {
                                                                setPdfPropId(prop.id);
                                                                setPdfPropDropdown(false);
                                                                setPdfNombreArchivo(generarNombreSugeridoPdf('UNO', prop.id));
                                                            }}
                                                        >
                                                            <Text style={[styles.dropdownItemText, { color: colors.text }]}>
                                                                Apto {prop.apto} • {prop.nombre}
                                                            </Text>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            </View>
                                        )}
                                    </View>
                                )}

                                {/* Tipo de Cuenta */}
                                <Text style={[styles.label, { color: colors.text }]}>2. ¿Qué tipo de pagos incluir?</Text>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                                    {([
                                        { id: 'TODOS', label: 'Todos (Mant. + Serv. + Gas)' },
                                        { id: 'MANTENIMIENTO', label: 'Solo Mantenimiento' },
                                        { id: 'EXTRAORDINARIO', label: 'Solo Servicios / Rep.' },
                                        { id: 'GAS', label: 'Solo Gas GLP' },
                                    ] as const).map((op) => {
                                        const activo = pdfTipoCuenta === op.id;
                                        return (
                                            <TouchableOpacity
                                                key={op.id}
                                                style={[
                                                    styles.aptoSelectChip,
                                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                    activo && {
                                                        backgroundColor: op.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                                        borderColor: op.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                                    },
                                                ]}
                                                onPress={() => setPdfTipoCuenta(op.id)}
                                            >
                                                <Text style={{ fontSize: 11.5, fontWeight: '800', color: activo ? '#FFFFFF' : colors.text }}>
                                                    {op.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                {/* Estado */}
                                <Text style={[styles.label, { color: colors.text }]}>3. Estado de los pagos</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {([
                                        { id: 'APROBADO', label: 'Solo Aprobados' },
                                        { id: 'TODOS', label: 'Todos' },
                                        { id: 'PENDIENTE_VALIDACION', label: 'Por Validar' },
                                    ] as const).map((e) => (
                                        <TouchableOpacity
                                            key={e.id}
                                            style={[
                                                styles.estadoOptionBtn,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                pdfEstado === e.id && { backgroundColor: colors.text, borderColor: colors.text },
                                            ]}
                                            onPress={() => setPdfEstado(e.id)}
                                        >
                                            <Text style={[styles.estadoOptionText, { color: colors.subText }, pdfEstado === e.id && { color: colors.bg }]}>
                                                {e.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                {/* Fechas opcionales */}
                                <Text style={[styles.label, { color: colors.text }]}>
                                    4. Rango de fechas (déjalo vacío para todos los tiempos)
                                </Text>
                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <View style={{ flex: 1 }}>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            value={pdfFechaDesde}
                                            onChangeText={setPdfFechaDesde}
                                            placeholder="Desde YYYY-MM-DD"
                                            placeholderTextColor={colors.subText}
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            value={pdfFechaHasta}
                                            onChangeText={setPdfFechaHasta}
                                            placeholder="Hasta YYYY-MM-DD"
                                            placeholderTextColor={colors.subText}
                                        />
                                    </View>
                                </View>

                                {/* Switches de imágenes */}
                                <View style={[styles.reclassBox, { backgroundColor: colors.inputBg, borderColor: colors.border, marginBottom: 10 }]}>
                                    <View style={{ flex: 1, paddingRight: 10 }}>
                                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                            Incluir fotos de vouchers en el PDF
                                        </Text>
                                        <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2 }}>
                                            Agrupa transferencias divididas con 1 sola foto para ahorrar hojas.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={pdfIncluirFotos}
                                        onValueChange={setPdfIncluirFotos}
                                        trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>

                                <View style={[styles.reclassBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <View style={{ flex: 1, paddingRight: 10 }}>
                                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                            Solo pagos que tengan imagen adjunta
                                        </Text>
                                        <Text style={{ fontSize: 11, color: colors.subText, marginTop: 2 }}>
                                            Omite pagos manuales en efectivo sin foto de comprobante.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={pdfSoloConImagen}
                                        onValueChange={setPdfSoloConImagen}
                                        trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>

                                {/* Nombre personalizado del archivo */}
                                <Text style={[styles.label, { color: colors.text }]}>
                                    5. Nombre del archivo PDF
                                </Text>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                                    <TextInput
                                        style={[
                                            styles.input,
                                            {
                                                flex: 1,
                                                marginBottom: 0,
                                                backgroundColor: colors.inputBg,
                                                borderColor: colors.border,
                                                color: colors.text,
                                            },
                                        ]}
                                        value={pdfNombreArchivo}
                                        onChangeText={setPdfNombreArchivo}
                                        placeholder="Ej: Vouchers_Apto_B2_Dic2026"
                                        placeholderTextColor={colors.subText}
                                        autoCapitalize="none"
                                    />
                                    <View
                                        style={{
                                            height: 44,
                                            paddingHorizontal: 12,
                                            borderRadius: 10,
                                            backgroundColor: colors.inputBg,
                                            borderWidth: 1,
                                            borderColor: colors.border,
                                            justifyContent: 'center',
                                        }}
                                    >
                                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.subText }}>.pdf</Text>
                                    </View>
                                </View>

                                {/* Preview resumen en vivo */}
                                <View style={[styles.calcPreviewBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                                    <Text style={{ fontSize: 11, fontWeight: '900', color: colors.primary }}>
                                        VISTA PREVIA DEL REPORTE PDF
                                    </Text>
                                    <Text style={{ fontSize: 14, fontWeight: '900', color: colors.text, marginTop: 4 }}>
                                        {resumenPdf.cantidad} pago(s) • {resumenPdf.vouchersUnicos} voucher(es) con foto
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.success, marginTop: 2 }}>
                                        Total a reportar: {formatRD(resumenPdf.totalGeneral)}
                                    </Text>
                                    <Text style={{ fontSize: 11, color: colors.subText, marginTop: 3 }}>
                                        Mant.: {formatRD(resumenPdf.totalMant)}  •  Servicios: {formatRD(resumenPdf.totalExtra)}  •  Gas: {formatRD(resumenPdf.totalGas)}
                                    </Text>
                                </View>

                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                                    <TouchableOpacity
                                        style={[styles.cancelBtn, { backgroundColor: colors.inputBg, minWidth: 90 }]}
                                        onPress={() => setModalPdfVisible(false)}
                                    >
                                        <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancelar</Text>
                                    </TouchableOpacity>

                                    {Platform.OS === 'android' && (
                                        <TouchableOpacity
                                            style={[
                                                styles.saveBtn,
                                                {
                                                    flex: 1,
                                                    minWidth: 115,
                                                    backgroundColor: colors.primary,
                                                    flexDirection: 'row',
                                                    justifyContent: 'center',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                },
                                                (generandoPdf || resumenPdf.cantidad === 0) && { opacity: 0.55 },
                                            ]}
                                            disabled={generandoPdf || resumenPdf.cantidad === 0}
                                            onPress={() => void exportarPdfVouchers('COMPARTIR')}
                                        >
                                            <Feather name="share-2" size={14} color="#FFFFFF" />
                                            <Text style={styles.saveBtnText}>Compartir</Text>
                                        </TouchableOpacity>
                                    )}

                                    <TouchableOpacity
                                        style={[
                                            styles.saveBtn,
                                            {
                                                flex: 1.4,
                                                minWidth: 115,
                                                backgroundColor: '#1E293B',
                                                flexDirection: 'row',
                                                justifyContent: 'center',
                                                alignItems: 'center',
                                                gap: 7,
                                            },
                                            (generandoPdf || resumenPdf.cantidad === 0) && { opacity: 0.55 },
                                        ]}
                                        disabled={generandoPdf || resumenPdf.cantidad === 0}
                                        onPress={() => void exportarPdfVouchers('GUARDAR')}
                                    >
                                        {generandoPdf ? (
                                            <ActivityIndicator size="small" color="#FFFFFF" />
                                        ) : (
                                            <Feather name="download" size={15} color="#FFFFFF" />
                                        )}
                                        <Text style={styles.saveBtnText}>
                                            {generandoPdf
                                                ? 'Generando...'
                                                : Platform.OS === 'android'
                                                    ? 'Guardar PDF'
                                                    : 'Descargar PDF'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            )}

            {/* MODAL NUEVO CARGO EXTRAORDINARIO */}
            {modalCargoVisible && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setModalCargoVisible(false)}
                >
                    <View style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]}>
                        <View style={[styles.modalCard, { backgroundColor: colors.card, maxWidth: 520 }]}>
                            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                <View style={styles.modalHeaderRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            Nuevo Cargo / Reparación Externa
                                        </Text>
                                        <Text style={[styles.modalSub, { color: colors.subText }]}>
                                            Se factura aparte de la cuota mensual y notifica automáticamente a las unidades.
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={() => setModalCargoVisible(false)}>
                                        <Feather name="x" size={20} color={colors.subText} />
                                    </TouchableOpacity>
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>Título de la Reparación / Servicio *</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={cargoTitulo}
                                    onChangeText={setCargoTitulo}
                                    placeholder="Ej: Reparación motor del portón eléctrico"
                                    placeholderTextColor={colors.subText}
                                />

                                <Text style={[styles.label, { color: colors.text }]}>Detalle / Motivo (Opcional)</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text, height: 68, paddingTop: 10, textAlignVertical: 'top' }]}
                                    multiline
                                    value={cargoDesc}
                                    onChangeText={setCargoDesc}
                                    placeholder="Ej: Cambio de tarjeta electrónica y mano de obra técnica"
                                    placeholderTextColor={colors.subText}
                                />

                                <Text style={[styles.label, { color: colors.text }]}>Categoría</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {([
                                        { id: 'REPARACION', label: 'Reparar' },
                                        { id: 'SERVICIO', label: 'Servicio' },
                                        { id: 'MEJORA', label: 'Mejora' },
                                        { id: 'OTRO', label: 'Otro' },
                                    ] as const).map((cat) => (
                                        <TouchableOpacity
                                            key={cat.id}
                                            style={[
                                                styles.estadoOptionBtn,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                cargoCategoria === cat.id && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                                            ]}
                                            onPress={() => setCargoCategoria(cat.id)}
                                        >
                                            <Text
                                                numberOfLines={1}
                                                adjustsFontSizeToFit
                                                style={[
                                                    styles.estadoOptionText,
                                                    { color: colors.subText },
                                                    cargoCategoria === cat.id && { color: '#FFFFFF' },
                                                ]}
                                            >
                                                {cat.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>Modo de Cálculo</Text>
                                <View style={styles.estadoSelectorRow}>
                                    <TouchableOpacity
                                        style={[
                                            styles.estadoOptionBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            cargoModo === 'DIVIDIR_TOTAL' && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                        onPress={() => setCargoModo('DIVIDIR_TOTAL')}
                                    >
                                        <Text style={[styles.estadoOptionText, { color: colors.subText }, cargoModo === 'DIVIDIR_TOTAL' && { color: '#FFFFFF' }]}>
                                            Dividir Monto Total
                                        </Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[
                                            styles.estadoOptionBtn,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            cargoModo === 'MONTO_FIJO_UNIDAD' && { backgroundColor: colors.primary, borderColor: colors.primary },
                                        ]}
                                        onPress={() => setCargoModo('MONTO_FIJO_UNIDAD')}
                                    >
                                        <Text style={[styles.estadoOptionText, { color: colors.subText }, cargoModo === 'MONTO_FIJO_UNIDAD' && { color: '#FFFFFF' }]}>
                                            Monto Fijo / Apto
                                        </Text>
                                    </TouchableOpacity>
                                </View>

                                <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>
                                            {cargoModo === 'DIVIDIR_TOTAL' ? 'Monto Total Factura (RD$) *' : 'Monto por Apartamento (RD$) *'}
                                        </Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            keyboardType="numeric"
                                            value={cargoMonto}
                                            onChangeText={setCargoMonto}
                                            placeholder={cargoModo === 'DIVIDIR_TOTAL' ? 'Ej: 20000' : 'Ej: 1500'}
                                            placeholderTextColor={colors.subText}
                                        />
                                    </View>
                                    <View style={{ flex: 0.9 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Fecha Límite</Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            value={cargoFechaLimite}
                                            onChangeText={setCargoFechaLimite}
                                            placeholder="YYYY-MM-DD"
                                            placeholderTextColor={colors.subText}
                                        />
                                    </View>
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>¿A qué unidades aplica?</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {([
                                        { id: 'TODOS', label: `Todos (${propietarios.length})` },
                                        { id: 'TORRE', label: 'Una Torre' },
                                        { id: 'APARTAMENTOS', label: 'Elegir Aptos' },
                                    ] as const).map((a) => (
                                        <TouchableOpacity
                                            key={a.id}
                                            style={[
                                                styles.estadoOptionBtn,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                cargoAlcance === a.id && { backgroundColor: colors.text, borderColor: colors.text },
                                            ]}
                                            onPress={() => setCargoAlcance(a.id)}
                                        >
                                            <Text style={[styles.estadoOptionText, { color: colors.subText }, cargoAlcance === a.id && { color: colors.bg }]}>
                                                {a.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                {cargoAlcance === 'TORRE' && (
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                                        {torresDisponibles.map((t) => (
                                            <TouchableOpacity
                                                key={t}
                                                style={[
                                                    styles.aptoSelectChip,
                                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                    cargoTorreSel === t && { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                                                ]}
                                                onPress={() => setCargoTorreSel(t)}
                                            >
                                                <Text style={{ fontSize: 12, fontWeight: '700', color: cargoTorreSel === t ? colors.primary : colors.text }}>
                                                    {t}
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                )}

                                {cargoAlcance === 'APARTAMENTOS' && (
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                                        {propietarios.map((p) => {
                                            const sel = cargoAptosSel.includes(p.apto);
                                            return (
                                                <TouchableOpacity
                                                    key={p.id}
                                                    style={[
                                                        styles.aptoSelectChip,
                                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                        sel && { backgroundColor: colors.primary, borderColor: colors.primary },
                                                    ]}
                                                    onPress={() => toggleAptoCargo(p.apto)}
                                                >
                                                    <Text style={{ fontSize: 12, fontWeight: '800', color: sel ? '#FFFFFF' : colors.text }}>
                                                        {p.apto}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                )}

                                <Text style={[styles.label, { color: colors.text }]}>¿Quién puede verlo y pagarlo?</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {([
                                        { id: 'AMBOS', label: 'Propietario / Inquilino' },
                                        { id: 'PROPIETARIO', label: 'Solo Propietario' },
                                        { id: 'INQUILINO', label: 'Solo Inquilino' },
                                    ] as const).map((r) => (
                                        <TouchableOpacity
                                            key={r.id}
                                            style={[
                                                styles.estadoOptionBtn,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                cargoResponsable === r.id && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                                            ]}
                                            onPress={() => setCargoResponsable(r.id)}
                                        >
                                            <Text style={[styles.estadoOptionText, { color: colors.subText, textAlign: 'center' }, cargoResponsable === r.id && { color: '#FFFFFF' }]}>
                                                {r.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <View style={[styles.calcPreviewBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                                        RESUMEN AUTOMÁTICO ({unidadesImpactadasPreview} UNIDADES)
                                    </Text>
                                    <Text style={{ fontSize: 14, fontWeight: '900', color: colors.text, marginTop: 4 }}>
                                        Cuota por apartamento: RD$ {calculoPreview.porUnidad.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </Text>
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.subText, marginTop: 2 }}>
                                        Meta total a recaudar: RD$ {calculoPreview.total.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </Text>
                                </View>

                                <TouchableOpacity
                                    style={[styles.uploadBtn, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                    onPress={() => void seleccionarImagenGenerica(setCargoSoporteUri)}
                                >
                                    <Feather name="file-text" size={17} color={colors.primary} />
                                    <Text style={[styles.uploadBtnText, { color: colors.primary }]}>
                                        {cargoSoporteUri ? 'Cambiar Foto de Cotización / Factura ✓' : 'Adjuntar Cotización o Foto del Daño (Opcional)'}
                                    </Text>
                                </TouchableOpacity>

                                {cargoSoporteUri && (
                                    <View style={[styles.previewBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <Image source={{ uri: cargoSoporteUri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                                        <TouchableOpacity style={[styles.removeVoucherX, { backgroundColor: colors.danger }]} onPress={() => setCargoSoporteUri(null)}>
                                            <Feather name="x" size={14} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    </View>
                                )}

                                <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                                    <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalCargoVisible(false)}>
                                        <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancelar</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[styles.saveBtn, { backgroundColor: '#0F766E' }, guardandoCargo && { opacity: 0.7 }]}
                                        disabled={guardandoCargo}
                                        onPress={() => void guardarNuevoCargoExtraordinario()}
                                    >
                                        <Text style={styles.saveBtnText}>
                                            {guardandoCargo ? 'Emitiendo...' : 'Emitir Cargo a Unidades'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            )}

            {/* MODAL PAGO MANUAL / EDICIÓN / RECLASIFICACIÓN / COBRO DE SERVICIO */}
            {modalVisible && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setModalVisible(false)}
                >
                    <View style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]}>
                        <View style={[styles.modalCard, { backgroundColor: colors.card, maxWidth: 500 }]}>
                            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                <View style={styles.modalHeaderRow}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                                            {pagoEditando
                                                ? `Modificar Pago #${pagoEditando.id}`
                                                : formTipoCuenta === 'EXTRAORDINARIO' && formCargoUnidadId
                                                    ? 'Registrar Cobro de Servicio'
                                                    : 'Registrar Pago Manual'}
                                        </Text>
                                        <Text style={[styles.modalSub, { color: colors.subText }]}>
                                            {pagoEditando
                                                ? 'Edita detalles o reclasifica el tipo de cuenta de este comprobante.'
                                                : 'Puedes subir voucher o registrar efectivo para mantenimiento, gas o servicios.'}
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={() => setModalVisible(false)}>
                                        <Feather name="x" size={20} color={colors.subText} />
                                    </TouchableOpacity>
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>Propietario / Unidad</Text>
                                <View style={{ zIndex: 10 }}>
                                    <TouchableOpacity
                                        style={[styles.dropdownBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}
                                        onPress={() => setDropdownAbierto(!dropdownAbierto)}
                                    >
                                        <Text style={{ color: formPropId ? colors.text : colors.subText, fontWeight: '600' }}>
                                            {formPropId ? getPropInfo(formPropId) : 'Seleccione una unidad...'}
                                        </Text>
                                        <Ionicons name="caret-down" size={16} color={colors.subText} />
                                    </TouchableOpacity>
                                    {dropdownAbierto && (
                                        <View style={[styles.dropdownList, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                            <ScrollView nestedScrollEnabled style={{ maxHeight: 160 }}>
                                                {propietarios.map((prop) => (
                                                    <TouchableOpacity
                                                        key={prop.id}
                                                        style={[styles.dropdownItem, { borderBottomColor: colors.inputBg }]}
                                                        onPress={() => {
                                                            setFormPropId(prop.id);
                                                            setFormCargoUnidadId(null);
                                                            setDropdownAbierto(false);
                                                        }}
                                                    >
                                                        <Text style={[styles.dropdownItemText, { color: colors.text }]}>
                                                            Apto {prop.apto} - {prop.nombre}
                                                        </Text>
                                                        <Text style={[styles.dropdownItemSub, { color: colors.subText }]}>
                                                            Balance actual: RD$ {Number(prop.balance ?? 0).toLocaleString()}
                                                        </Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </ScrollView>
                                        </View>
                                    )}
                                </View>

                                <Text style={[styles.label, { color: colors.text, marginTop: 14 }]}>Tipo de Cuenta</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {([
                                        { id: 'MANTENIMIENTO', label: 'Mantenimiento' },
                                        { id: 'EXTRAORDINARIO', label: 'Servicio / Rep.' },
                                        { id: 'GAS', label: 'Gas GLP' },
                                    ] as const).map((tc) => (
                                        <TouchableOpacity
                                            key={tc.id}
                                            style={[
                                                styles.estadoOptionBtn,
                                                { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                formTipoCuenta === tc.id && {
                                                    backgroundColor: tc.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                                    borderColor: tc.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                                },
                                            ]}
                                            onPress={() => {
                                                setFormTipoCuenta(tc.id);
                                                if (tc.id !== 'EXTRAORDINARIO') setFormCargoUnidadId(null);
                                            }}
                                        >
                                            <Text
                                                style={[
                                                    styles.estadoOptionText,
                                                    { color: colors.subText },
                                                    formTipoCuenta === tc.id && { color: '#FFFFFF' },
                                                ]}
                                            >
                                                {tc.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                {formTipoCuenta === 'EXTRAORDINARIO' && (
                                    <View style={[styles.safeHintPill, { backgroundColor: '#0F766E18', borderColor: '#0F766E45' }]}>
                                        <Feather name="shield" size={13} color="#0F766E" />
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#0F766E', flex: 1 }}>
                                            Subcuenta aislada: este pago nunca altera el balance mensual de mantenimiento.
                                        </Text>
                                    </View>
                                )}

                                {formTipoCuenta === 'EXTRAORDINARIO' && formPropId && (
                                    <View style={{ marginBottom: 14 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>
                                            ¿A cuál reparación / servicio corresponde?
                                        </Text>
                                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                            <TouchableOpacity
                                                style={[
                                                    styles.aptoSelectChip,
                                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                    formCargoUnidadId === null && { backgroundColor: '#0F766E20', borderColor: '#0F766E' },
                                                ]}
                                                onPress={() => setFormCargoUnidadId(null)}
                                            >
                                                <Text style={{ fontSize: 11, fontWeight: '700', color: formCargoUnidadId === null ? '#0F766E' : colors.subText }}>
                                                    Servicio general / histórico
                                                </Text>
                                            </TouchableOpacity>

                                            {cargosDisponiblesParaPropietario.map((cg) => {
                                                const sel = formCargoUnidadId === cg.idCargoUnidad;
                                                return (
                                                    <TouchableOpacity
                                                        key={cg.idCargoUnidad}
                                                        style={[
                                                            styles.aptoSelectChip,
                                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                            sel && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                                                        ]}
                                                        onPress={() => {
                                                            setFormCargoUnidadId(cg.idCargoUnidad);
                                                            if (!pagoEditando) {
                                                                if (cg.pendiente > 0) setFormMonto(cg.pendiente.toFixed(2));
                                                                const p = mapaPropietarios.get(formPropId);
                                                                setFormConcepto(`Pago ${cg.titulo}${p ? ` - Apto ${p.apto}` : ''}`);
                                                            }
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 11, fontWeight: '800', color: sel ? '#FFFFFF' : colors.text }}>
                                                            {cg.titulo} {cg.pendiente > 0 ? `(RD$ ${cg.pendiente.toLocaleString()})` : '(Pagado)'}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>
                                    </View>
                                )}

                                {mostrarSwitchReclasificar && (
                                    <View style={[styles.reclassBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                                        <View style={{ flex: 1, paddingRight: 10 }}>
                                            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>
                                                Solo reclasificar etiqueta (Recomendado)
                                            </Text>
                                            <Text style={{ fontSize: 11, color: colors.text, marginTop: 2 }}>
                                                Corrige la etiqueta del historial sin restar este monto del balance de mantenimiento del propietario.
                                            </Text>
                                        </View>
                                        <Switch
                                            value={soloReclasificar}
                                            onValueChange={setSoloReclasificar}
                                            trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                            thumbColor="#FFFFFF"
                                        />
                                    </View>
                                )}

                                <View style={{ flexDirection: 'row', gap: 12 }}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Monto (RD$)</Text>
                                        <TextInput
                                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                            keyboardType="numeric"
                                            value={formMonto}
                                            onChangeText={setFormMonto}
                                            placeholderTextColor={colors.subText}
                                            placeholder="Ej: 1500"
                                        />
                                    </View>
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.label, { color: colors.text }]}>Método</Text>
                                        <View style={{ flexDirection: 'row', gap: 4 }}>
                                            <TouchableOpacity
                                                style={[styles.metodoBtn, { backgroundColor: colors.inputBg }, formMetodo === 'EFECTIVO' && { backgroundColor: colors.text }]}
                                                onPress={() => setFormMetodo('EFECTIVO')}
                                            >
                                                <Text style={[styles.metodoText, { color: colors.subText }, formMetodo === 'EFECTIVO' && { color: colors.bg }]}>
                                                    Efectivo
                                                </Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[styles.metodoBtn, { backgroundColor: colors.inputBg }, formMetodo === 'TRANSFERENCIA' && { backgroundColor: colors.text }]}
                                                onPress={() => setFormMetodo('TRANSFERENCIA')}
                                            >
                                                <Text style={[styles.metodoText, { color: colors.subText }, formMetodo === 'TRANSFERENCIA' && { color: colors.bg }]}>
                                                    Transf.
                                                </Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>Estado de Validación</Text>
                                <View style={styles.estadoSelectorRow}>
                                    {(
                                        [
                                            { id: 'APROBADO', label: '✓ Aprobado' },
                                            { id: 'PENDIENTE_VALIDACION', label: '⏳ Pendiente' },
                                            { id: 'RECHAZADO', label: '✕ Rechazado' },
                                        ] as const
                                    ).map((est) => (
                                        <TouchableOpacity
                                            key={est.id}
                                            style={[styles.estadoOptionBtn, { backgroundColor: colors.inputBg, borderColor: colors.border }, formEstado === est.id && { backgroundColor: colors.text, borderColor: colors.text }]}
                                            onPress={() => setFormEstado(est.id)}
                                        >
                                            <Text style={[styles.estadoOptionText, { color: colors.subText }, formEstado === est.id && { color: colors.bg }]}>
                                                {est.label}
                                            </Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>

                                <Text style={[styles.label, { color: colors.text }]}>Concepto del pago</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={formConcepto}
                                    onChangeText={setFormConcepto}
                                    placeholderTextColor={colors.subText}
                                    placeholder="Ej: Pago reparación motor portón - Apto B-3"
                                />

                                <TouchableOpacity
                                    style={[styles.uploadBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
                                    onPress={() => void seleccionarImagenGenerica(setFormVoucher)}
                                >
                                    <Feather name="image" size={18} color={colors.primary} />
                                    <Text style={[styles.uploadBtnText, { color: colors.primary }]}>
                                        {formVoucher ? 'Cambiar Imagen del Comprobante ✓' : 'Adjuntar Recibo / Voucher (Opcional)'}
                                    </Text>
                                </TouchableOpacity>

                                {formVoucher && (
                                    <View style={[styles.previewBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                        <Image
                                            source={{ uri: formVoucher }}
                                            style={{ width: '100%', height: '100%' }}
                                            resizeMode="contain"
                                        />
                                        <TouchableOpacity style={[styles.removeVoucherX, { backgroundColor: colors.danger }]} onPress={() => setFormVoucher(null)}>
                                            <Feather name="x" size={14} color="#FFFFFF" />
                                        </TouchableOpacity>
                                    </View>
                                )}

                                <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                                    <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalVisible(false)}>
                                        <Text style={[styles.cancelBtnText, { color: colors.text }]}>Cancelar</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={[
                                            styles.saveBtn,
                                            { backgroundColor: formTipoCuenta === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary },
                                            guardando && { opacity: 0.7 },
                                        ]}
                                        disabled={guardando}
                                        onPress={() => void guardarPagoModal()}
                                    >
                                        <Text style={styles.saveBtnText}>
                                            {guardando
                                                ? 'Guardando...'
                                                : pagoEditando
                                                    ? 'Guardar Cambios'
                                                    : formTipoCuenta === 'EXTRAORDINARIO'
                                                        ? 'Registrar Cobro'
                                                        : 'Aplicar al Balance'}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </ScrollView>
                        </View>
                    </View>
                </Modal>
            )}

            {/* VISOR PANTALLA COMPLETA */}
            {visorAbierto && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setVisorAbierto(false)}
                >
                    <View
                        style={[
                            styles.lightboxBackdrop,
                            {
                                backgroundColor: darkMode ? 'rgba(0,0,0,0.92)' : 'rgba(15, 23, 42, 0.94)',
                                paddingBottom: bottomSafeModal,
                            },
                        ]}
                    >
                        <View style={styles.lightboxTopBar}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.lightboxTitle}>
                                    {soporteEnVisor
                                        ? soporteEnVisor.titulo
                                        : pagoEnVisor
                                            ? getPropInfo(pagoEnVisor.idPropietario)
                                            : 'Comprobante'}
                                </Text>
                                <Text style={styles.lightboxSub}>
                                    {soporteEnVisor
                                        ? soporteEnVisor.subtitulo
                                        : pagoEnVisor
                                            ? `RD$ ${pagoEnVisor.monto.toLocaleString()} • ${pagoEnVisor.metodoPago} • ${pagoEnVisor.concepto}`
                                            : ''}
                                </Text>
                            </View>
                            <TouchableOpacity style={styles.lightboxCloseBtn} onPress={() => setVisorAbierto(false)}>
                                <Feather name="x" size={22} color="#FFFFFF" />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.lightboxImageWrapper}>
                            {uriVisor ? (
                                <Image
                                    source={{ uri: uriVisor }}
                                    style={styles.lightboxFullImage}
                                    resizeMode="contain"
                                />
                            ) : null}
                        </View>

                        {pagoEnVisor && (
                            <View style={[styles.lightboxBottomBar, { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }]}>
                                <TouchableOpacity
                                    style={[styles.lightboxEditBtn, { backgroundColor: '#6D28D9' }]}
                                    onPress={() => {
                                        const target = pagoEnVisor;
                                        setVisorAbierto(false);
                                        abrirModalDividirExistente(target);
                                    }}
                                >
                                    <Feather name="git-branch" size={16} color="#FFFFFF" />
                                    <Text style={styles.lightboxEditBtnText}>Dividir Transferencia</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.lightboxEditBtn, { backgroundColor: colors.primary }]}
                                    onPress={() => {
                                        const target = pagoEnVisor;
                                        setVisorAbierto(false);
                                        abrirModalEditarPago(target);
                                    }}
                                >
                                    <Feather name="edit-3" size={16} color="#FFFFFF" />
                                    <Text style={styles.lightboxEditBtnText}>Modificar / Clasificar</Text>
                                </TouchableOpacity>
                            </View>
                        )}
                    </View>
                </Modal>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: 20, paddingBottom: 60 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
    pageTitle: { fontSize: 22, fontWeight: '800' },
    pageSub: { fontSize: 13 },
    newBtn: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, flexDirection: 'row', gap: 7, alignItems: 'center' },
    newBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
    tabsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
    tabBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1 },
    tabText: { fontSize: 12, fontWeight: '700' },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, height: 44, paddingHorizontal: 14, marginBottom: 14 },
    searchInput: { flex: 1, height: '100%', fontSize: 13, paddingVertical: 0, includeFontPadding: false, outlineStyle: 'none' } as any,
    paginationBar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, marginBottom: 14 },
    paginationInfo: { fontSize: 12, fontWeight: '600' },
    paginationBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
    pageBtnText: { fontSize: 12, fontWeight: '700' },
    pageBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    pageBadgeText: { fontSize: 12, fontWeight: '800' },
    emptyText: { textAlign: 'center', marginTop: 20, fontStyle: 'italic' },
    emptyCargoCard: { borderRadius: 18, padding: 30, borderWidth: 1, alignItems: 'center' },
    emptyCargoTitle: { fontSize: 16, fontWeight: '800', marginTop: 10, textAlign: 'center' },
    emptyCargoSub: { fontSize: 12, marginTop: 4, textAlign: 'center', maxWidth: 360 },
    pagoCard: { borderRadius: 16, padding: 18, borderWidth: 1 },
    pagoHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderBottomWidth: 1, paddingBottom: 12, marginBottom: 12, gap: 10 },
    pagoApto: { fontSize: 16, fontWeight: '800' },
    pagoFecha: { fontSize: 12, marginTop: 2 },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    badgeText: { fontSize: 11, fontWeight: '800' },
    typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    typeBadgeTxt: { fontSize: 10, fontWeight: '800' },
    progressLabel: { fontSize: 12, fontWeight: '700' },
    progressPct: { fontSize: 12, fontWeight: '800' },
    progressTrack: { height: 10, borderRadius: 6, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 6 },
    unitsBreakdownBox: { marginTop: 12, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
    unitRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
    cobrarUnitBtn: { backgroundColor: '#0F766E', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 4 },
    cobrarUnitBtnTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
    aptoSelectChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
    calcPreviewBox: { borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 14 },
    safeHintPill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, marginBottom: 12 },
    reclassBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 14 },
    addPartidaBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
    splitPartCard: { borderRadius: 12, borderWidth: 1, padding: 12 },
    miniFillBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
    pagoDetalles: { flexDirection: 'row', gap: 12 },
    lbl: { fontSize: 11, fontWeight: '700', marginBottom: 2 },
    valAmount: { fontSize: 16, fontWeight: '800' },
    valText: { fontSize: 13, fontWeight: '600' },
    voucherCont: { marginTop: 14, padding: 12, borderRadius: 12, borderWidth: 1 },
    voucherHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    zoomBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    zoomBtnText: { fontSize: 11, fontWeight: '800' },
    voucherThumb: { width: '100%', height: 140, borderRadius: 8, marginTop: 10 },
    accionesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16, paddingTop: 14, borderTopWidth: 1 },
    actionBtn: { flex: 1, minWidth: 150, paddingVertical: 11, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    actionBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
    editPagoBtn: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    editPagoBtnText: { fontSize: 12, fontWeight: '800' },
    modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalCard: { width: '100%', maxWidth: 480, maxHeight: '90%', borderRadius: 20, padding: 24 },
    modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
    modalTitle: { fontSize: 18, fontWeight: '800' },
    modalSub: { fontSize: 12, marginTop: 2 },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
    dropdownBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: 10, height: 44, paddingHorizontal: 14 },
    dropdownList: { borderWidth: 1, borderBottomLeftRadius: 10, borderBottomRightRadius: 10, borderTopWidth: 0, overflow: 'hidden' },
    dropdownItem: { padding: 12, borderBottomWidth: 1 },
    dropdownItemText: { fontSize: 13, fontWeight: '700' },
    dropdownItemSub: { fontSize: 11, marginTop: 2 },
    input: { borderWidth: 1, borderRadius: 10, height: 44, paddingHorizontal: 14, paddingVertical: 0, includeFontPadding: false, fontSize: 14, marginBottom: 14, outlineStyle: 'none' } as any,
    metodoBtn: { flex: 1, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    metodoText: { fontSize: 12, fontWeight: '700' },
    estadoSelectorRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
    estadoOptionBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    estadoOptionText: { fontSize: 11, fontWeight: '800' },
    uploadBtn: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    uploadBtnText: { fontSize: 13, fontWeight: '700' },
    previewBox: { position: 'relative', width: '100%', height: 125, marginTop: 10, borderRadius: 10, overflow: 'hidden', borderWidth: 1 },
    removeVoucherX: { position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    cancelBtn: { flex: 1, paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
    cancelBtnText: { fontSize: 13, fontWeight: '700' },
    saveBtn: { flex: 1.5, paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
    saveBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
    lightboxBackdrop: { flex: 1, justifyContent: 'space-between', padding: 24, paddingTop: 48 },
    lightboxTopBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.15)' },
    lightboxTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
    lightboxSub: { color: '#94A3B8', fontSize: 13, marginTop: 2 },
    lightboxCloseBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
    lightboxImageWrapper: { flex: 1, justifyContent: 'center', alignItems: 'center', marginVertical: 16 },
    lightboxFullImage: { width: '100%', height: '100%', borderRadius: 12 },
    lightboxBottomBar: { alignItems: 'center', paddingTop: 10 },
    lightboxEditBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
    lightboxEditBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});