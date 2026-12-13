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

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;
const ITEMS_POR_PAGINA = 6;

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
    tipoCuenta: 'MANTENIMIENTO' | 'GAS' | 'EXTRAORDINARIO';
    idCargoUnidad?: number | null;
    estado: 'PENDIENTE_VALIDACION' | 'APROBADO' | 'RECHAZADO';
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
    const [formTipoCuenta, setFormTipoCuenta] = useState<'MANTENIMIENTO' | 'GAS' | 'EXTRAORDINARIO'>('MANTENIMIENTO');
    const [formCargoUnidadId, setFormCargoUnidadId] = useState<number | null>(null);
    const [formMonto, setFormMonto] = useState('');
    const [formMetodo, setFormMetodo] = useState<string>('EFECTIVO');
    const [formConcepto, setFormConcepto] = useState('');
    const [formEstado, setFormEstado] = useState<'PENDIENTE_VALIDACION' | 'APROBADO' | 'RECHAZADO'>('APROBADO');
    const [formVoucher, setFormVoucher] = useState<string | null>(null);
    const [soloReclasificar, setSoloReclasificar] = useState(true);
    const [dropdownAbierto, setDropdownAbierto] = useState(false);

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
                    const tipoNorm: 'MANTENIMIENTO' | 'GAS' | 'EXTRAORDINARIO' =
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
                        estado: estadoNorm,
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

    const torresDisponibles = useMemo(() => {
        const setTorres = new Set<string>();
        propietarios.forEach((p) => {
            const t = p.torre && p.torre.trim() ? p.torre.trim() : determinarTorreSimple(p.apto);
            setTorres.add(t);
        });
        return Array.from(setTorres).sort();
    }, [propietarios]);

    const cargosDisponiblesParaPropietario = useMemo(() => {
        if (!formPropId) return [];
        const lista: Array<{ idCargoUnidad: number; titulo: string; pendiente: number; estado: string }> = [];
        cargosResumen.forEach((resumen) => {
            if (resumen.cargo.estado === 'CANCELADO') return;
            const u = resumen.unidades.find((x) => Number(x.idPropietario) === Number(formPropId));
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
    }, [cargosResumen, formPropId]);

    // Solo permite reclasificar sin tocar balance cuando se migra un pago viejo APROBADO desde MANTENIMIENTO hacia SERVICIO o GAS
    const mostrarSwitchReclasificar = useMemo(() => {
        if (!pagoEditando) return false;
        if (pagoEditando.estado !== 'APROBADO' || formEstado !== 'APROBADO') return false;
        if (pagoEditando.tipoCuenta !== 'MANTENIMIENTO') return false;
        if (formTipoCuenta === 'MANTENIMIENTO') return false;
        const montoNum = Number(formMonto);
        return Number.isFinite(montoNum) && Math.abs(montoNum - Number(pagoEditando.monto)) <= 0.001;
    }, [pagoEditando, formEstado, formMonto, formTipoCuenta]);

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
            return (
                propInfo.includes(q) ||
                concepto.includes(q) ||
                fecha.includes(q) ||
                montoStr.includes(q) ||
                tipoStr.includes(q)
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
                        Valida comprobantes, reclasifica pagos o cobra reparaciones y servicios externos
                    </Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <TouchableOpacity
                        style={[styles.newBtn, { backgroundColor: '#0F766E' }]}
                        onPress={abrirModalNuevoCargo}
                    >
                        <Feather name="tool" size={15} color="#FFFFFF" />
                        <Text style={styles.newBtnText}>Nuevo Cargo / Reparación</Text>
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
                            : 'Filtrar pagos por apartamento, propietario, fecha o concepto...'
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
                            <View style={styles.lightboxBottomBar}>
                                <TouchableOpacity
                                    style={[styles.lightboxEditBtn, { backgroundColor: colors.primary }]}
                                    onPress={() => {
                                        const target = pagoEnVisor;
                                        setVisorAbierto(false);
                                        abrirModalEditarPago(target);
                                    }}
                                >
                                    <Feather name="edit-3" size={16} color="#FFFFFF" />
                                    <Text style={styles.lightboxEditBtnText}>Modificar / Clasificar este Pago</Text>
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