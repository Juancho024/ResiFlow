import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    TextInput,
    StyleSheet,
    Modal,
    Platform,
    Image,
    ActivityIndicator,
    Switch,
    Linking,
    KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { SessionStore, ResiAlert, UserSession } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import * as ImagePicker from 'expo-image-picker';

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;

const aBase64Puro = (uri: string | null): string | null => {
    if (!uri) return null;
    const partes = uri.split(',');
    return partes.length > 1 ? partes[1] : uri;
};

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

const normalizarTexto = (txt: string | undefined | null): string =>
    String(txt || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();

interface MesAdeudadoItem {
    id: number;
    mesAnio: string;
    montoMes: number;
    montoPendienteDeEsteMes: number;
    descripcion: string;
}

interface FacturaGasItem {
    id: number;
    fecha: string;
    lecturaAnterior: number;
    lecturaActual: number;
    consumoM3: number;
    totalPagar: number;
    estado: string;
}

interface MiCargoItem {
    idCargoUnidad: number;
    idCargo: number;
    idPropietario: number;
    apto: string;
    titulo: string;
    descripcion?: string;
    categoria: string;
    responsablePago: string;
    fechaLimite?: string;
    soporteUrl?: string | null;
    montoAsignado: number;
    montoPagado: number;
    montoPendiente: number;
    estado: 'PENDIENTE' | 'EN_REVISION' | 'PAGADO' | 'EXONERADO';
}

interface InquilinoResumen {
    id: number;
    nombre: string;
    username: string;
    telefono?: string;
    estado?: string;
}

interface ContratoAlquiler {
    id: number;
    idResidencial: number;
    idPropietario: number;
    idUsuarioInquilino?: number | null;
    apto: string;
    montoAlquiler: number;
    moneda: string;
    diaCorte: number;
    puedePagarMantenimiento: boolean;
    notas?: string;
    estado: string;
}

interface PagoAlquilerItem {
    id: number;
    idResidencial: number;
    idContrato: number;
    idPropietario: number;
    idUsuarioInquilino?: number | null;
    nombreInquilino?: string;
    apto: string;
    periodo: string;
    monto: number;
    moneda: string;
    metodoPago: string;
    concepto: string;
    comprobanteUrl?: string | null;
    estado: 'PENDIENTE_VALIDACION' | 'APROBADO' | 'RECHAZADO';
    notaPropietario?: string | null;
    fechaPago?: string;
}

interface PanelAlquilerResponse {
    rol: string;
    idPropietario: number;
    apto: string;
    nombrePropietario: string;
    telefonoPropietario?: string | null;
    inquilino: InquilinoResumen | null;
    contrato: ContratoAlquiler | null;
    mantenimiento: {
        autorizado: boolean;
        idPropietario: number;
        balance?: number | null;
        totalAbonado?: number | null;
        cuotaReferencia?: number | null;
        ultimoMesRegistrado?: string | null;
        mesesAdeudados: MesAdeudadoItem[];
    } | null;
    resumenAlquiler: {
        totalAprobado: number;
        cantidadPendientes: number;
        pagadoMesActual: boolean;
        periodoActual: string;
    };
    pagosAlquiler: PagoAlquilerItem[];
}

export default function PropietarioDashboard() {
    const router = useRouter();
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const esInquilino = session?.rol === 'INQUILINO';
    const miAptoSesion = session?.unidad?.replace('Apto. ', '').trim() || 'A-1';

    const { colors, darkMode } = useAppTheme();
    const tealAccent = darkMode ? '#2DD4BF' : '#0F766E';
    const purpleAccent = darkMode ? '#A78BFA' : '#7C3AED';
    const amberAccent = darkMode ? '#FBBF24' : '#B45309';

    const [cargando, setCargando] = useState(true);
    const [enviandoPago, setEnviandoPago] = useState(false);
    const [idPropietarioBD, setIdPropietarioBD] = useState<number | null>(null);
    const [miAptoReal, setMiAptoReal] = useState<string>(miAptoSesion);
    const [nombrePropietarioReal, setNombrePropietarioReal] = useState<string>(session?.nombre || 'Residente');
    const [recibidoMant, setRecibidoMant] = useState(0);
    const [balanceMant, setBalanceMant] = useState(0);
    const [cuotaReferenciaMes, setCuotaReferenciaMes] = useState(858);

    const [mesesAdeudados, setMesesAdeudados] = useState<MesAdeudadoItem[]>([]);
    const [ultimoMesRegistrado, setUltimoMesRegistrado] = useState<string>('Al corriente');
    const [pagosEnRevisionMant, setPagosEnRevisionMant] = useState<number>(0);

    const [facturasGasPendientes, setFacturasGasPendientes] = useState<FacturaGasItem[]>([]);
    const [ultimaLecturaGas, setUltimaLecturaGas] = useState<FacturaGasItem | null>(null);
    const [pagosEnRevisionGas, setPagosEnRevisionGas] = useState<number>(0);

    // Cargos Extraordinarios / Servicios y Reparaciones
    const [misCargos, setMisCargos] = useState<MiCargoItem[]>([]);
    const [soporteVisor, setSoporteVisor] = useState<{ titulo: string; url: string } | null>(null);

    // FASE 4: Panel Privado de Inquilino & Alquiler
    const [panelAlquiler, setPanelAlquiler] = useState<PanelAlquilerResponse | null>(null);
    const [modalInquilinoVisible, setModalInquilinoVisible] = useState(false);
    const [guardandoInquilino, setGuardandoInquilino] = useState(false);
    const [inqNombre, setInqNombre] = useState('');
    const [inqUsername, setInqUsername] = useState('');
    const [inqTelefono, setInqTelefono] = useState('');
    const [inqPassword, setInqPassword] = useState('');
    const [verInqPass, setVerInqPass] = useState(false);
    const [alqMonto, setAlqMonto] = useState('');
    const [alqMoneda, setAlqMoneda] = useState<'RD$' | 'US$'>('RD$');
    const [alqDiaCorte, setAlqDiaCorte] = useState('1');
    const [alqPuedeMant, setAlqPuedeMant] = useState(false);
    const [alqNotas, setAlqNotas] = useState('');

    // FASE 4: Modal Pago de Alquiler (Inquilino reporta o Propietario registra cobro manual)
    const [modalPagoAlqVisible, setModalPagoAlqVisible] = useState(false);
    const [enviandoPagoAlq, setEnviandoPagoAlq] = useState(false);
    const [pagoAlqPeriodo, setPagoAlqPeriodo] = useState('');
    const [pagoAlqMonto, setPagoAlqMonto] = useState('');
    const [pagoAlqMetodo, setPagoAlqMetodo] = useState<'TRANSFERENCIA' | 'EFECTIVO'>('TRANSFERENCIA');
    const [pagoAlqConcepto, setPagoAlqConcepto] = useState('');
    const [pagoAlqNotaProp, setPagoAlqNotaProp] = useState('');
    const [pagoAlqVoucherUri, setPagoAlqVoucherUri] = useState<string | null>(null);

    // Modal de Pago del Residencial (Mantenimiento / Servicios / Gas)
    const [modalVisible, setModalVisible] = useState(false);
    const [cuentaSeleccionada, setCuentaSeleccionada] = useState<'MANTENIMIENTO' | 'GAS' | 'EXTRA'>(
        esInquilino ? 'EXTRA' : 'MANTENIMIENTO'
    );
    const [cargoUnidadSeleccionado, setCargoUnidadSeleccionado] = useState<MiCargoItem | null>(null);
    const [metodoPago, setMetodoPago] = useState<'TRANSFERENCIA' | 'EFECTIVO'>('TRANSFERENCIA');
    const [montoPago, setMontoPago] = useState('');
    const [confirmacionNo, setConfirmacionNo] = useState('');
    const [etiquetaVoucher, setEtiquetaVoucher] = useState('');
    const [imagenVoucherUri, setImagenVoucherUri] = useState<string | null>(null);

    useEffect(() => {
        const currentSession = SessionStore.getSession();
        if (currentSession) {
            setSession(currentSession);
        }
        void cargarEstadoCompletoUnidad();
    }, []);

    const cargarEstadoCompletoUnidad = async () => {
        setCargando(true);
        const headers = SessionStore.getAuthHeaders();
        const current = SessionStore.getSession();
        const soyInquilino = current?.rol === 'INQUILINO';

        try {
            const [resProps, resFin, resGas, resPagos, resCargos, resAlquiler] = await Promise.all([
                soyInquilino
                    ? Promise.resolve(null)
                    : fetch(`${API_BASE}/propietarios?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                soyInquilino
                    ? Promise.resolve(null)
                    : fetch(`${API_BASE}/registro-financiero?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/registro-gas?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/pagos?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/cargos-extraordinarios/mis-cargos`, { headers }).catch(() => null),
                fetch(`${API_BASE}/alquiler/panel`, { headers }).catch(() => null),
            ]);

            if (
                (resProps && SessionStore.handleUnauthorized(resProps.status, router)) ||
                (resFin && SessionStore.handleUnauthorized(resFin.status, router)) ||
                (resGas && SessionStore.handleUnauthorized(resGas.status, router)) ||
                (resPagos && SessionStore.handleUnauthorized(resPagos.status, router)) ||
                (resCargos && SessionStore.handleUnauthorized(resCargos.status, router)) ||
                (resAlquiler && SessionStore.handleUnauthorized(resAlquiler.status, router))
            ) {
                return;
            }

            let aptoBusqueda = miAptoSesion;
            let propIdEncontrado: number | null = null;
            let balanceActualNum = 0;

            // Panel privado de Inquilino & Alquiler
            let datosAlq: PanelAlquilerResponse | null = null;
            if (resAlquiler?.ok) {
                datosAlq = await resAlquiler.json();
                setPanelAlquiler(datosAlq);
                if (datosAlq) {
                    if (datosAlq.apto) {
                        aptoBusqueda = datosAlq.apto;
                        setMiAptoReal(datosAlq.apto);
                    }
                    if (datosAlq.idPropietario) {
                        propIdEncontrado = datosAlq.idPropietario;
                        setIdPropietarioBD(datosAlq.idPropietario);
                    }
                    if (datosAlq.nombrePropietario) {
                        setNombrePropietarioReal(datosAlq.nombrePropietario);
                    }
                    // Si es inquilino con permiso autorizado para pagar mantenimiento, cargamos sus cifras
                    if (soyInquilino && datosAlq.mantenimiento?.autorizado) {
                        balanceActualNum = Number(datosAlq.mantenimiento.balance ?? 0);
                        setBalanceMant(balanceActualNum);
                        setRecibidoMant(Number(datosAlq.mantenimiento.totalAbonado ?? 0));
                        setCuotaReferenciaMes(Number(datosAlq.mantenimiento.cuotaReferencia ?? 858));
                        setUltimoMesRegistrado(datosAlq.mantenimiento.ultimoMesRegistrado || 'Al corriente');
                        setMesesAdeudados(
                            Array.isArray(datosAlq.mantenimiento.mesesAdeudados)
                                ? datosAlq.mantenimiento.mesesAdeudados
                                : []
                        );
                    }
                }
            }

            if (!soyInquilino && resProps?.ok) {
                const dataProps = await resProps.json();
                const aptoBuscadoNorm = normalizarTexto(miAptoSesion);
                const nombreBuscado = String(session?.nombre || '').trim().toLowerCase();

                const miInfo = dataProps.find((p: any) => {
                    const aptoPropNorm = normalizarTexto(p.apto || p.numApto);
                    const nombreProp = String(p.nombre || p.nombrePropietario || '').trim().toLowerCase();
                    return (
                        (session?.id && p.idUsuario === session.id) ||
                        (aptoBuscadoNorm && aptoPropNorm === aptoBuscadoNorm) ||
                        (nombreBuscado &&
                            (nombreProp === nombreBuscado ||
                                nombreProp.includes(nombreBuscado) ||
                                nombreBuscado.includes(nombreProp)))
                    );
                });

                if (miInfo) {
                    propIdEncontrado = miInfo.id;
                    aptoBusqueda = miInfo.apto || miInfo.numApto || miAptoSesion;
                    balanceActualNum = parseFloat(String(miInfo.balance ?? miInfo.saldoPendiente ?? 0)) || 0;
                    const abonadoNum = parseFloat(String(miInfo.totalAbonado ?? miInfo.totalabonado ?? 0)) || 0;

                    setIdPropietarioBD(miInfo.id);
                    setMiAptoReal(aptoBusqueda);
                    setNombrePropietarioReal(miInfo.nombre || miInfo.nombrePropietario || session?.nombre || '');
                    setRecibidoMant(abonadoNum);
                    setBalanceMant(balanceActualNum);
                }
            }

            if (!soyInquilino && resFin?.ok) {
                const dataFin = await resFin.json();
                const registrosPublicados = dataFin
                    .filter((r: any) => String(r.estado || 'PUBLICADO').toUpperCase() !== 'BORRADOR')
                    .sort((a: any, b: any) => b.id - a.id);

                if (registrosPublicados.length > 0) {
                    const ultimo = registrosPublicados[0];
                    const cuotaUltima = parseFloat(ultimo.montoPagar ?? ultimo.cuotaMensual ?? 858) || 858;
                    setCuotaReferenciaMes(cuotaUltima);
                    setUltimoMesRegistrado((ultimo.mesCuota || ultimo.mesAnio || 'Mes actual').toUpperCase());

                    if (balanceActualNum < 0) {
                        let deudaRestante = Math.abs(balanceActualNum);
                        const listaDeuda: MesAdeudadoItem[] = [];

                        for (const reg of registrosPublicados) {
                            if (deudaRestante <= 0.01) break;
                            const valorMes = parseFloat(reg.montoPagar ?? reg.cuotaMensual ?? cuotaUltima) || cuotaUltima;
                            const montoDeEsteMes = Math.min(deudaRestante, valorMes);

                            listaDeuda.push({
                                id: reg.id,
                                mesAnio: (reg.mesCuota || reg.mesAnio || 'Periodo').toUpperCase(),
                                montoMes: valorMes,
                                montoPendienteDeEsteMes: montoDeEsteMes,
                                descripcion: reg.descripcion || 'Cuota de mantenimiento común',
                            });

                            deudaRestante = Math.max(0, deudaRestante - montoDeEsteMes);
                        }

                        if (deudaRestante > 1) {
                            listaDeuda.push({
                                id: 9999,
                                mesAnio: 'BALANCE ANTERIOR ACUMULADO',
                                montoMes: deudaRestante,
                                montoPendienteDeEsteMes: deudaRestante,
                                descripcion: 'Saldo pendiente de periodos previos',
                            });
                        }

                        setMesesAdeudados(listaDeuda.reverse());
                    } else {
                        setMesesAdeudados([]);
                    }
                } else if (balanceActualNum < 0) {
                    setMesesAdeudados([
                        {
                            id: 1,
                            mesAnio: 'CUOTA MENSUAL PENDIENTE',
                            montoMes: Math.abs(balanceActualNum),
                            montoPendienteDeEsteMes: Math.abs(balanceActualNum),
                            descripcion: 'Mantenimiento ordinario del residencial',
                        },
                    ]);
                }
            }

            if (resPagos?.ok) {
                const allPagos = await resPagos.json();
                const listaPagosMios = propIdEncontrado
                    ? allPagos.filter((p: any) => Number(p.idPropietario) === Number(propIdEncontrado))
                    : allPagos;

                const pendMant = listaPagosMios.filter(
                    (p: any) =>
                        p.estado === 'PENDIENTE_VALIDACION' &&
                        String(p.tipoCuenta || 'MANTENIMIENTO').toUpperCase() === 'MANTENIMIENTO' &&
                        !String(p.concepto || '').toLowerCase().includes('gas')
                ).length;

                const pendGas = listaPagosMios.filter(
                    (p: any) =>
                        p.estado === 'PENDIENTE_VALIDACION' &&
                        (String(p.tipoCuenta || '').toUpperCase() === 'GAS' ||
                            String(p.concepto || '').toLowerCase().includes('gas'))
                ).length;

                setPagosEnRevisionMant(pendMant);
                setPagosEnRevisionGas(pendGas);
            }

            if (resGas?.ok) {
                const dataGas = await resGas.json();
                const aptoNorm = normalizarTexto(aptoBusqueda);

                const misLecturas: FacturaGasItem[] = dataGas
                    .filter((rg: any) => normalizarTexto(rg.apto) === aptoNorm)
                    .map((rg: any) => {
                        const ant = parseFloat(rg.balanceAnterior ?? rg.balanceanterior ?? 0) || 0;
                        const act = parseFloat(rg.balanceNuevo ?? rg.balancenuevo ?? 0) || 0;
                        const total = parseFloat(rg.totalPagar ?? rg.totalapagar ?? 0) || 0;
                        const diferenciaLectura = act - ant;
                        return {
                            id: rg.id,
                            fecha: rg.fecha || 'Reciente',
                            lecturaAnterior: ant,
                            lecturaActual: act,
                            consumoM3: Math.max(0, diferenciaLectura),
                            totalPagar: total,
                            estado: String(rg.estado || 'PENDIENTE').toUpperCase(),
                        };
                    });

                if (misLecturas.length > 0) {
                    const indiceUltimo = misLecturas.length - 1;
                    setUltimaLecturaGas(misLecturas[indiceUltimo]);
                    const pendientesGas = misLecturas.filter(
                        (g) => g.estado === 'PENDIENTE' && g.totalPagar > 0
                    );
                    setFacturasGasPendientes(pendientesGas);
                } else {
                    setUltimaLecturaGas(null);
                    setFacturasGasPendientes([]);
                }
            }

            if (resCargos?.ok) {
                const dataCargos = await resCargos.json();
                setMisCargos(Array.isArray(dataCargos) ? dataCargos : []);
            }
        } catch (error) {
            console.error('Error cargando estado de unidad:', error);
        } finally {
            setCargando(false);
        }
    };

    const inquilinoPuedeMant = Boolean(esInquilino && panelAlquiler?.mantenimiento?.autorizado);
    const puedeVerYPagarMant = !esInquilino || inquilinoPuedeMant;

    const deudaTotalMant = balanceMant < 0 ? Math.abs(balanceMant) : 0;
    const deudaTotalGas = facturasGasPendientes.reduce((acc, f) => acc + f.totalPagar, 0);
    const cargosPendientes = misCargos.filter((c) => c.estado !== 'PAGADO' && c.estado !== 'EXONERADO');
    const deudaTotalCargos = cargosPendientes.reduce((acc, c) => acc + Number(c.montoPendiente || 0), 0);

    const pagosAlquilerPendientes = (panelAlquiler?.pagosAlquiler || []).filter(
        (p) => p.estado === 'PENDIENTE_VALIDACION'
    );
    const monedaContrato = panelAlquiler?.contrato?.moneda || 'RD$';
    const montoAlquilerContrato = Number(panelAlquiler?.contrato?.montoAlquiler || 0);

    // ========================================================================
    // ACCIONES DE INQUILINO & ALQUILER (FASE 4)
    // ========================================================================
    const abrirWhatsAppContacto = async (telefono?: string | null, nombre?: string) => {
        const telRaw = String(telefono || '').trim();
        if (!telRaw || telRaw === 'Sin teléfono') {
            ResiAlert.warning('Sin Teléfono', 'No hay un número de teléfono registrado.');
            return;
        }
        let limpio = telRaw.replace(/\D/g, '');
        if (limpio.length === 10 && /^(809|829|849)/.test(limpio)) limpio = `1${limpio}`;
        const url = `https://wa.me/${limpio}?text=${encodeURIComponent(`Hola ${nombre || ''}, te escribo desde ResiFlow respecto al Apto ${miAptoReal}.`)}`;
        try {
            if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank');
            else await Linking.openURL(url);
        } catch {
            ResiAlert.error('Error', 'No se pudo abrir WhatsApp.');
        }
    };

    const abrirModalGestionarInquilino = () => {
        const inq = panelAlquiler?.inquilino;
        const cont = panelAlquiler?.contrato;
        setInqNombre(inq?.nombre || '');
        setInqUsername(inq?.username || '');
        setInqTelefono(inq?.telefono && inq.telefono !== 'Sin teléfono' ? inq.telefono : '');
        setInqPassword('');
        setVerInqPass(false);
        setAlqMonto(cont && Number(cont.montoAlquiler) > 0 ? String(cont.montoAlquiler) : '');
        setAlqMoneda(cont?.moneda === 'US$' ? 'US$' : 'RD$');
        setAlqDiaCorte(cont?.diaCorte ? String(cont.diaCorte) : '1');
        setAlqPuedeMant(Boolean(cont?.puedePagarMantenimiento));
        setAlqNotas(cont?.notas || '');
        setModalInquilinoVisible(true);
    };

    const guardarInquilinoYContrato = async () => {
        if (!inqNombre.trim() || !inqUsername.trim()) {
            ResiAlert.warning('Datos Obligatorios', 'Ingresa el nombre y el usuario de acceso para tu inquilino.');
            return;
        }
        if (!panelAlquiler?.inquilino && inqPassword.trim().length < 4) {
            ResiAlert.warning('Contraseña Requerida', 'Asigna una contraseña inicial de al menos 4 caracteres.');
            return;
        }
        const diaNum = Math.min(31, Math.max(1, parseInt(alqDiaCorte, 10) || 1));
        const montoNum = Math.max(0, parseFloat(alqMonto) || 0);

        setGuardandoInquilino(true);
        try {
            const res = await fetch(`${API_BASE}/alquiler/inquilino`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    nombre: inqNombre.trim(),
                    username: inqUsername.trim(),
                    telefono: inqTelefono.trim() || 'Sin teléfono',
                    password: inqPassword.trim() || undefined,
                    montoAlquiler: montoNum,
                    moneda: alqMoneda,
                    diaCorte: diaNum,
                    puedePagarMantenimiento: alqPuedeMant,
                    notas: alqNotas.trim(),
                    estadoContrato: 'ACTIVO',
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                const actualizado = await res.json();
                setPanelAlquiler(actualizado);
                setModalInquilinoVisible(false);
                ResiAlert.success(
                    panelAlquiler?.inquilino ? 'Inquilino Actualizado' : 'Inquilino Creado',
                    `La cuenta @${inqUsername.trim()} quedó activa para tu Apto ${miAptoReal}.` +
                    (alqPuedeMant
                        ? ' Puede pagar mantenimiento al administrador y subirte comprobantes de alquiler.'
                        : ' Solo verá sus servicios, gas y alquiler privado (sin ver tu balance de mantenimiento).')
                );
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('No se pudo guardar', err?.message || 'Verifica que el usuario no esté en uso.');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoInquilino(false);
        }
    };

    const confirmarRevocarInquilino = () => {
        const inq = panelAlquiler?.inquilino;
        if (!inq) return;
        ResiAlert.confirm({
            titulo: '¿Revocar Acceso de Inquilino?',
            mensaje: `Se eliminará la cuenta @${inq.username} (${inq.nombre}). Tu historial de pagos de alquiler anteriores se conservará intacto.`,
            textoConfirmar: 'Sí, Revocar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const res = await fetch(`${API_BASE}/alquiler/inquilino`, {
                        method: 'DELETE',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;
                    if (res.ok) {
                        setModalInquilinoVisible(false);
                        await cargarEstadoCompletoUnidad();
                        ResiAlert.toast('Acceso de inquilino revocado', 'INFO');
                    }
                } catch {
                    ResiAlert.error('Error', 'No se pudo revocar la cuenta del inquilino.');
                }
            },
        });
    };

    const abrirModalPagoAlquiler = () => {
        const periodoSug = panelAlquiler?.resumenAlquiler?.periodoActual || 'Mes Actual';
        setPagoAlqPeriodo(periodoSug);
        setPagoAlqMonto(montoAlquilerContrato > 0 ? montoAlquilerContrato.toFixed(2) : '');
        setPagoAlqMetodo('TRANSFERENCIA');
        setPagoAlqConcepto(`Alquiler ${periodoSug} - Apto ${miAptoReal}`);
        setPagoAlqNotaProp('');
        setPagoAlqVoucherUri(null);
        setModalPagoAlqVisible(true);
    };

    const confirmarPagoAlquiler = async () => {
        const montoNum = parseFloat(pagoAlqMonto) || 0;
        if (montoNum <= 0) {
            ResiAlert.warning('Monto Inválido', 'Ingresa un monto de alquiler mayor a 0.');
            return;
        }
        if (!pagoAlqPeriodo.trim()) {
            ResiAlert.warning('Período Requerido', 'Indica el mes que corresponde (ej: Diciembre 2026).');
            return;
        }

        setEnviandoPagoAlq(true);
        try {
            const res = await fetch(`${API_BASE}/alquiler/pagos`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    periodo: pagoAlqPeriodo.trim(),
                    monto: montoNum,
                    metodoPago: pagoAlqMetodo,
                    concepto: pagoAlqConcepto.trim() || `Alquiler ${pagoAlqPeriodo.trim()} - Apto ${miAptoReal}`,
                    comprobanteImgBase64: aBase64Puro(pagoAlqVoucherUri),
                    notaPropietario: !esInquilino ? pagoAlqNotaProp.trim() : undefined,
                    estado: !esInquilino ? 'APROBADO' : 'PENDIENTE_VALIDACION',
                    fechaPago: new Date().toISOString(),
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setModalPagoAlqVisible(false);
                await cargarEstadoCompletoUnidad();
                ResiAlert.success(
                    esInquilino ? 'Comprobante de Alquiler Enviado' : 'Cobro de Alquiler Registrado',
                    esInquilino
                        ? 'Tu comprobante fue enviado de forma privada al propietario para su aprobación.'
                        : 'El pago de alquiler fue registrado y aprobado en tu historial privado.'
                );
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('No se pudo registrar', err?.message || 'Error guardando el pago de alquiler.');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setEnviandoPagoAlq(false);
        }
    };

    const validarPagoAlquilerRapido = (pago: PagoAlquilerItem, nuevoEstado: 'APROBADO' | 'RECHAZADO') => {
        const ejecutar = async () => {
            try {
                const res = await fetch(`${API_BASE}/alquiler/pagos/${pago.id}`, {
                    method: 'PUT',
                    headers: SessionStore.getAuthHeaders(true),
                    body: JSON.stringify({ estado: nuevoEstado }),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;
                if (res.ok) {
                    await cargarEstadoCompletoUnidad();
                    ResiAlert.toast(
                        nuevoEstado === 'APROBADO' ? 'Alquiler aprobado ✓' : 'Comprobante rechazado',
                        nuevoEstado === 'APROBADO' ? 'SUCCESS' : 'INFO'
                    );
                }
            } catch {
                ResiAlert.error('Error', 'No se pudo actualizar el pago de alquiler.');
            }
        };

        if (nuevoEstado === 'RECHAZADO') {
            ResiAlert.confirm({
                titulo: '¿Rechazar Comprobante de Alquiler?',
                mensaje: `Se rechazará el pago de ${pago.moneda} ${Number(pago.monto).toLocaleString()} (${pago.periodo}) y se notificará a ${pago.nombreInquilino || 'tu inquilino'}.`,
                textoConfirmar: 'Sí, Rechazar',
                peligro: true,
                onConfirm: () => void ejecutar(),
            });
        } else {
            void ejecutar();
        }
    };

    // ========================================================================
    // ACCIONES DE PAGOS DEL RESIDENCIAL (MANTENIMIENTO / SERVICIOS / GAS)
    // ========================================================================
    const abrirModalPago = (
        tipo: 'MANTENIMIENTO' | 'GAS' | 'EXTRA',
        montoSugerido?: number,
        conceptoSugerido?: string,
        cargoItem?: MiCargoItem
    ) => {
        if (!puedeVerYPagarMant && tipo === 'MANTENIMIENTO') return;

        setCuentaSeleccionada(tipo);
        setCargoUnidadSeleccionado(cargoItem || null);
        setImagenVoucherUri(null);
        setConfirmacionNo('');

        if (tipo === 'MANTENIMIENTO') {
            if (montoSugerido && conceptoSugerido) {
                setMontoPago(montoSugerido.toFixed(2));
                setEtiquetaVoucher(conceptoSugerido);
            } else if (deudaTotalMant > 0) {
                const nombresMeses = mesesAdeudados.map((m) => m.mesAnio).join(', ');
                setMontoPago(deudaTotalMant.toFixed(2));
                setEtiquetaVoucher(
                    `Pago Mantenimiento (${nombresMeses || 'Saldo Pendiente'}) - Apto ${miAptoReal}`
                );
            } else {
                setMontoPago(cuotaReferenciaMes.toFixed(2));
                setEtiquetaVoucher(`Pago Adelantado Mantenimiento - Apto ${miAptoReal}`);
            }
        } else if (tipo === 'GAS') {
            const montoGas = montoSugerido ?? (deudaTotalGas > 0 ? deudaTotalGas : 0);
            setMontoPago(montoGas > 0 ? montoGas.toFixed(2) : '');
            setEtiquetaVoucher(
                conceptoSugerido ||
                `Pago Consumo Gas GLP (${facturasGasPendientes.map((f) => f.fecha).join(', ') || 'Medidor'}) - Apto ${miAptoReal}`
            );
        } else {
            const montoExtra = cargoItem
                ? Number(cargoItem.montoPendiente || cargoItem.montoAsignado)
                : montoSugerido || 0;
            setMontoPago(montoExtra > 0 ? montoExtra.toFixed(2) : '');
            setEtiquetaVoucher(
                cargoItem
                    ? `Pago ${cargoItem.titulo} - Apto ${miAptoReal}`
                    : conceptoSugerido || `Servicio / Reparación Extraordinaria - Apto ${miAptoReal}`
            );
        }

        setModalVisible(true);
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
                ResiAlert.warning('Permiso Requerido', 'Necesitamos acceso a tu galería para subir la captura del voucher.');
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
                ResiAlert.toast('Voucher adjuntado correctamente', 'SUCCESS');
            }
        }
    };

    const confirmarPagoPropietario = async () => {
        const montoNum = parseFloat(montoPago) || 0;
        if (montoNum <= 0) {
            ResiAlert.warning(
                'Monto Inválido',
                'Por favor ingresa un monto válido mayor a RD$ 0.00 para reportar tu pago.'
            );
            return;
        }

        const idPropTarget =
            cargoUnidadSeleccionado?.idPropietario ??
            idPropietarioBD ??
            panelAlquiler?.idPropietario ??
            null;

        if (!esInquilino && !idPropTarget) {
            ResiAlert.error(
                'Unidad No Vinculada',
                'No se encontró el registro de tu unidad en la base de datos del residencial.'
            );
            return;
        }

        setEnviandoPago(true);

        const prefijoConcepto =
            cuentaSeleccionada === 'GAS' && !etiquetaVoucher.toLowerCase().includes('gas')
                ? `Pago Consumo Gas GLP - ${etiquetaVoucher}`
                : etiquetaVoucher;

        const tipoCuentaFinal =
            cuentaSeleccionada === 'EXTRA'
                ? 'EXTRAORDINARIO'
                : cuentaSeleccionada === 'GAS'
                    ? 'GAS'
                    : 'MANTENIMIENTO';

        const payload = {
            idResidencial,
            idPropietario: idPropTarget,
            monto: montoNum,
            metodoPago,
            tipoCuenta: tipoCuentaFinal,
            idCargoUnidad: cargoUnidadSeleccionado?.idCargoUnidad ?? null,
            concepto: prefijoConcepto + (confirmacionNo.trim() ? ` (Ref: ${confirmacionNo.trim()})` : ''),
            comprobanteImg: aBase64Puro(imagenVoucherUri),
            estado: 'PENDIENTE_VALIDACION',
            fechaPago: new Date().toISOString(),
        };

        try {
            const res = await fetch(`${API_BASE}/pagos`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });

            if (SessionStore.handleUnauthorized(res.status, router)) return;

            if (res.ok) {
                setModalVisible(false);
                await cargarEstadoCompletoUnidad();
                ResiAlert.success(
                    'Comprobante Enviado',
                    '¡Tu comprobante fue enviado al administrador! Se aplicará automáticamente tan pronto sea validado.'
                );
            } else {
                const errData = await res.json().catch(() => null);
                ResiAlert.error(
                    'No se pudo registrar',
                    errData?.message || 'Hubo un inconveniente al guardar el pago en el servidor. Inténtalo de nuevo.'
                );
            }
        } catch (error) {
            console.error('Error enviando pago:', error);
            ResiAlert.error(
                'Error de Conexión',
                'No se pudo conectar con el servidor de ResiFlow. Verifica tu conexión a internet.'
            );
        } finally {
            setEnviandoPago(false);
        }
    };

    const tieneDeudaMant = balanceMant < 0;
    const tieneDeudaGas = deudaTotalGas > 0;
    const tieneDeudaCargos = deudaTotalCargos > 0;

    if (cargando) {
        return (
            <View style={[styles.container, { justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }]}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={{ marginTop: 10, color: colors.subText, fontWeight: '600' }}>
                    Consultando estado de cuenta de Apto {miAptoReal}...
                </Text>
            </View>
        );
    }

    return (
        <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>
            {/* ========================================================================
                VISTA INQUILINO: BIENVENIDA + ALQUILER PRIVADO CON EL PROPIETARIO
               ======================================================================== */}
            {esInquilino && (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: amberAccent }]}>
                    <View style={styles.headerRow}>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.tagBlue, { color: amberAccent }]}>
                                ALQUILER DEL INMUEBLE • PRIVADO CON PROPIETARIO
                            </Text>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Apto {miAptoReal} • Hola, {session?.nombre}
                            </Text>
                            <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                Propietario: {panelAlquiler?.nombrePropietario || nombrePropietarioReal}
                            </Text>
                        </View>
                        <View
                            style={[
                                styles.statusBadgeGreen,
                                {
                                    backgroundColor: panelAlquiler?.resumenAlquiler?.pagadoMesActual
                                        ? colors.successBg
                                        : pagosAlquilerPendientes.length > 0
                                            ? colors.warningBg
                                            : colors.primarySoft,
                                },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statusBadgeText,
                                    {
                                        color: panelAlquiler?.resumenAlquiler?.pagadoMesActual
                                            ? colors.success
                                            : pagosAlquilerPendientes.length > 0
                                                ? colors.warning
                                                : colors.primary,
                                    },
                                ]}
                            >
                                {panelAlquiler?.resumenAlquiler?.pagadoMesActual
                                    ? `● ${panelAlquiler.resumenAlquiler.periodoActual.toUpperCase()} PAGADO`
                                    : pagosAlquilerPendientes.length > 0
                                        ? `⏳ ${pagosAlquilerPendientes.length} EN REVISIÓN`
                                        : `● ${panelAlquiler?.resumenAlquiler?.periodoActual?.toUpperCase() || 'MES ACTUAL'}`}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.metricsRow}>
                        <View style={[styles.metricBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <Text style={[styles.metricLabel, { color: colors.subText }]}>Cuota Mensual de Alquiler</Text>
                            <Text style={[styles.metricVal, { color: colors.text }]}>
                                {montoAlquilerContrato > 0
                                    ? `${monedaContrato} ${montoAlquilerContrato.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                                    : 'No definida'}
                            </Text>
                            <Text style={[styles.metricSub, { color: colors.subText }]}>
                                Día de pago: {panelAlquiler?.contrato?.diaCorte || 1} de cada mes
                            </Text>
                        </View>

                        <View style={[styles.metricBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <Text style={[styles.metricLabel, { color: colors.subText }]}>Alquiler Pagado (Aprobado)</Text>
                            <Text style={[styles.metricVal, { color: colors.success }]}>
                                {monedaContrato}{' '}
                                {Number(panelAlquiler?.resumenAlquiler?.totalAprobado || 0).toLocaleString('en-US', {
                                    minimumFractionDigits: 2,
                                })}
                            </Text>
                            <Text style={[styles.metricSub, { color: colors.subText }]}>
                                Histórico privado con tu propietario
                            </Text>
                        </View>
                    </View>

                    {panelAlquiler?.contrato?.notas ? (
                        <View style={[styles.infoNoteBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <Feather name="info" size={15} color={amberAccent} />
                            <Text style={{ fontSize: 12, color: colors.text, flex: 1 }}>
                                <Text style={{ fontWeight: '800' }}>Datos de pago del propietario: </Text>
                                {panelAlquiler.contrato.notas}
                            </Text>
                        </View>
                    ) : null}

                    <View style={styles.buttonsRow}>
                        <TouchableOpacity
                            style={[styles.payPrimaryBtn, { backgroundColor: '#B45309' }]}
                            onPress={abrirModalPagoAlquiler}
                        >
                            <Feather name="upload" size={17} color="#FFFFFF" />
                            <Text style={styles.payPrimaryBtnText}>Reportar Pago de Alquiler</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.secondaryDarkBtn,
                                {
                                    backgroundColor: darkMode ? colors.inputBg : '#2D3E4E',
                                    borderColor: colors.border,
                                    borderWidth: darkMode ? 1 : 0,
                                },
                            ]}
                            onPress={() => router.push('/(propietario)/mis-pagos')}
                        >
                            <Feather name="file-text" size={16} color="#FFFFFF" />
                            <Text style={styles.secondaryDarkBtnText}>Historial de Alquiler & Recibos</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            {/* ========================================================================
                CUENTA 1: MANTENIMIENTO DEL RESIDENCIAL
                (Propietario siempre la ve; Inquilino solo si el Propietario lo autorizó)
               ======================================================================== */}
            {puedeVerYPagarMant && (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={styles.headerRow}>
                        <View>
                            <Text style={[styles.tagBlue, { color: colors.primary }]}>
                                {esInquilino
                                    ? 'MANTENIMIENTO DEL RESIDENCIAL • AUTORIZADO POR PROPIETARIO'
                                    : 'CUENTA 1 • MANTENIMIENTO DEL RESIDENCIAL'}
                            </Text>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Apto {miAptoReal} • Propietario: {nombrePropietarioReal}
                            </Text>
                        </View>
                        <View
                            style={[
                                styles.statusBadgeGreen,
                                { backgroundColor: colors.successBg },
                                tieneDeudaMant && { backgroundColor: colors.dangerBg },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statusBadgeText,
                                    { color: colors.success },
                                    tieneDeudaMant && { color: colors.danger },
                                ]}
                            >
                                {tieneDeudaMant
                                    ? `▲ DEBE ${mesesAdeudados.length} ${mesesAdeudados.length === 1 ? 'MES' : 'MESES'}`
                                    : '● AL DÍA (SOLVENTE)'}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.metricsRow}>
                        <View style={[styles.metricBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                            <Text style={[styles.metricLabel, { color: colors.subText }]}>Total Abonado a la Fecha</Text>
                            <Text style={[styles.metricVal, { color: colors.text }]}>
                                RD$ {recibidoMant.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                            </Text>
                            <Text style={[styles.metricSub, { color: colors.subText }]}>Histórico de pagos aprobados</Text>
                        </View>

                        <View
                            style={[
                                styles.metricBox,
                                tieneDeudaMant
                                    ? { backgroundColor: colors.dangerBg, borderColor: colors.danger }
                                    : { backgroundColor: colors.successBg, borderColor: colors.success },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.metricLabel,
                                    tieneDeudaMant ? { color: colors.danger } : { color: colors.success },
                                ]}
                            >
                                {tieneDeudaMant ? 'Total Pendiente a Pagar' : 'Balance Actual'}
                            </Text>
                            <Text
                                style={[
                                    styles.metricVal,
                                    tieneDeudaMant ? { color: colors.danger } : { color: colors.success },
                                ]}
                            >
                                {tieneDeudaMant
                                    ? `RD$ ${deudaTotalMant.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                                    : `RD$ +${balanceMant.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                            </Text>
                            <Text
                                style={[
                                    styles.metricSub,
                                    tieneDeudaMant ? { color: colors.danger } : { color: colors.success },
                                ]}
                            >
                                {tieneDeudaMant
                                    ? `Acumulado de ${mesesAdeudados.length} ${mesesAdeudados.length === 1 ? 'periodo' : 'periodos'}`
                                    : `No debes ningún mes (Último: ${ultimoMesRegistrado})`}
                            </Text>
                        </View>
                    </View>

                    {tieneDeudaMant ? (
                        <View
                            style={[
                                styles.debtBreakdownBox,
                                { backgroundColor: darkMode ? '#450a0a' : '#FFF5F5', borderColor: colors.danger },
                            ]}
                        >
                            <View style={styles.debtHeaderRow}>
                                <Feather name="alert-circle" size={16} color={colors.danger} />
                                <Text style={[styles.debtHeaderTitle, { color: colors.danger }]}>
                                    Desglose de Meses Pendientes de Pago ({mesesAdeudados.length}):
                                </Text>
                            </View>

                            {mesesAdeudados.map((m) => (
                                <View
                                    key={`${m.id}-${m.mesAnio}`}
                                    style={[
                                        styles.debtMonthRow,
                                        { backgroundColor: colors.card, borderColor: colors.dangerBg },
                                    ]}
                                >
                                    <View style={{ flex: 1 }}>
                                        <Text style={[styles.debtMonthName, { color: colors.text }]}>
                                            Mes: {m.mesAnio}
                                        </Text>
                                        <Text style={[styles.debtMonthDesc, { color: colors.subText }]}>
                                            {m.descripcion}
                                        </Text>
                                    </View>
                                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                        <Text style={[styles.debtMonthAmount, { color: colors.danger }]}>
                                            RD$ {m.montoPendienteDeEsteMes.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </Text>
                                        <TouchableOpacity
                                            style={[styles.paySingleMonthBtn, { backgroundColor: colors.dangerBg }]}
                                            onPress={() =>
                                                abrirModalPago(
                                                    'MANTENIMIENTO',
                                                    m.montoPendienteDeEsteMes,
                                                    `Pago Mantenimiento ${m.mesAnio} - Apto ${miAptoReal}`
                                                )
                                            }
                                        >
                                            <Text style={[styles.paySingleMonthTxt, { color: colors.danger }]}>
                                                Pagar este mes
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            ))}
                        </View>
                    ) : (
                        <View
                            style={[
                                styles.upToDateBox,
                                { backgroundColor: colors.successBg, borderColor: colors.success },
                            ]}
                        >
                            <Feather name="check-circle" size={18} color={colors.success} />
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.upToDateTitle, { color: colors.success }]}>
                                    ¡Al día con el mantenimiento del residencial!
                                </Text>
                                <Text style={[styles.upToDateSub, { color: colors.success }]}>
                                    No hay meses pendientes. Total histórico abonado: RD${' '}
                                    {recibidoMant.toLocaleString('en-US', { minimumFractionDigits: 2 })}.
                                </Text>
                            </View>
                        </View>
                    )}

                    {pagosEnRevisionMant > 0 && (
                        <View style={[styles.pendingReviewBanner, { backgroundColor: colors.warningBg }]}>
                            <Feather name="clock" size={15} color={colors.warning} />
                            <Text style={[styles.pendingReviewText, { color: colors.warning }]}>
                                Hay {pagosEnRevisionMant} comprobante(s) de mantenimiento en revisión por el administrador.
                            </Text>
                        </View>
                    )}

                    <View style={styles.buttonsRow}>
                        <TouchableOpacity
                            style={[styles.payPrimaryBtn, { backgroundColor: colors.primary }]}
                            onPress={() => abrirModalPago('MANTENIMIENTO')}
                        >
                            <Feather name="credit-card" size={18} color="#FFFFFF" />
                            <Text style={styles.payPrimaryBtnText}>
                                {tieneDeudaMant
                                    ? `Pagar Total Adeudado (RD$ ${deudaTotalMant.toLocaleString()})`
                                    : 'Reportar Pago / Abono por Adelantado'}
                            </Text>
                        </TouchableOpacity>

                        {!esInquilino && (
                            <TouchableOpacity
                                style={[
                                    styles.secondaryDarkBtn,
                                    {
                                        backgroundColor: darkMode ? colors.inputBg : '#2D3E4E',
                                        borderColor: colors.border,
                                        borderWidth: darkMode ? 1 : 0,
                                    },
                                ]}
                                onPress={() => router.push('/(propietario)/mis-pagos')}
                            >
                                <Feather name="file-text" size={17} color="#FFFFFF" />
                                <Text style={styles.secondaryDarkBtnText}>Ver Mis Recibos y PDF</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
            )}

            {/* ========================================================================
                FASE 4 (SOLO PROPIETARIO): MI INQUILINO & ALQUILER PRIVADO
               ======================================================================== */}
            {!esInquilino && (
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: amberAccent }]}>
                    <View style={styles.headerRow}>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.tagBlue, { color: amberAccent }]}>
                                MI INQUILINO & ALQUILER • 100% PRIVADO (NO VISIBLE PARA ADMIN)
                            </Text>
                            <Text style={[styles.cardTitle, { color: colors.text }]}>
                                Gestión de Inquilino - Apto {miAptoReal}
                            </Text>
                        </View>
                        <View
                            style={[
                                styles.statusBadgeGreen,
                                {
                                    backgroundColor: pagosAlquilerPendientes.length > 0
                                        ? colors.warningBg
                                        : panelAlquiler?.inquilino
                                            ? colors.successBg
                                            : colors.inputBg,
                                },
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statusBadgeText,
                                    {
                                        color: pagosAlquilerPendientes.length > 0
                                            ? colors.warning
                                            : panelAlquiler?.inquilino
                                                ? colors.success
                                                : colors.subText,
                                    },
                                ]}
                            >
                                {pagosAlquilerPendientes.length > 0
                                    ? `⏳ ${pagosAlquilerPendientes.length} ALQUILER POR VALIDAR`
                                    : panelAlquiler?.inquilino
                                        ? '● INQUILINO ACTIVO'
                                        : 'SIN INQUILINO'}
                            </Text>
                        </View>
                    </View>

                    {!panelAlquiler?.inquilino ? (
                        <>
                            <View
                                style={[
                                    styles.upToDateBox,
                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                ]}
                            >
                                <Feather name="key" size={19} color={amberAccent} />
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.upToDateTitle, { color: colors.text }]}>
                                        ¿Tienes tu apartamento alquilado?
                                    </Text>
                                    <Text style={[styles.upToDateSub, { color: colors.subText }]}>
                                        Crea un usuario para tu inquilino desde aquí. Podrá pagarte el alquiler cada mes con voucher privado (el administrador nunca ve ese dinero) y opcionalmente autorizarlo a pagar el mantenimiento.
                                    </Text>
                                </View>
                            </View>

                            <View style={styles.buttonsRow}>
                                <TouchableOpacity
                                    style={[styles.payPrimaryBtn, { backgroundColor: '#B45309' }]}
                                    onPress={abrirModalGestionarInquilino}
                                >
                                    <Feather name="user-plus" size={17} color="#FFFFFF" />
                                    <Text style={styles.payPrimaryBtnText}>Crear Usuario de Inquilino</Text>
                                </TouchableOpacity>

                                {(panelAlquiler?.pagosAlquiler?.length || 0) > 0 && (
                                    <TouchableOpacity
                                        style={[styles.secondaryDarkBtn, { backgroundColor: colors.inputBg, borderColor: colors.border, borderWidth: 1 }]}
                                        onPress={() => router.push('/(propietario)/mis-pagos')}
                                    >
                                        <Feather name="clock" size={16} color={colors.text} />
                                        <Text style={[styles.secondaryDarkBtnText, { color: colors.text }]}>
                                            Ver Historial de Alquiler ({panelAlquiler?.pagosAlquiler.length})
                                        </Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        </>
                    ) : (
                        <>
                            {/* Ficha del Inquilino activo */}
                            <View style={[styles.tenantSummaryCard, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                    <View style={{ flex: 1, minWidth: 160 }}>
                                        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                                            {panelAlquiler.inquilino.nombre}
                                        </Text>
                                        <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                            Usuario: @{panelAlquiler.inquilino.username} • Tel: {panelAlquiler.inquilino.telefono || 'Sin teléfono'}
                                        </Text>
                                    </View>
                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        {panelAlquiler.inquilino.telefono && panelAlquiler.inquilino.telefono !== 'Sin teléfono' && (
                                            <TouchableOpacity
                                                style={[styles.smallActionPill, { backgroundColor: colors.successBg }]}
                                                onPress={() =>
                                                    void abrirWhatsAppContacto(
                                                        panelAlquiler.inquilino?.telefono,
                                                        panelAlquiler.inquilino?.nombre
                                                    )
                                                }
                                            >
                                                <Feather name="message-circle" size={13} color={colors.success} />
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: colors.success }}>
                                                    WhatsApp
                                                </Text>
                                            </TouchableOpacity>
                                        )}
                                        <TouchableOpacity
                                            style={[styles.smallActionPill, { backgroundColor: colors.primarySoft }]}
                                            onPress={abrirModalGestionarInquilino}
                                        >
                                            <Feather name="sliders" size={13} color={colors.primary} />
                                            <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>
                                                Configurar
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                                    <View style={[styles.metaChip, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                        <Text style={{ fontSize: 11, fontWeight: '800', color: colors.text }}>
                                            Renta: {montoAlquilerContrato > 0 ? `${monedaContrato} ${montoAlquilerContrato.toLocaleString()}` : 'Sin fijar'} (Día {panelAlquiler.contrato?.diaCorte || 1})
                                        </Text>
                                    </View>
                                    <View
                                        style={[
                                            styles.metaChip,
                                            {
                                                backgroundColor: panelAlquiler.contrato?.puedePagarMantenimiento
                                                    ? colors.successBg
                                                    : colors.card,
                                                borderColor: panelAlquiler.contrato?.puedePagarMantenimiento
                                                    ? colors.success
                                                    : colors.border,
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={{
                                                fontSize: 11,
                                                fontWeight: '800',
                                                color: panelAlquiler.contrato?.puedePagarMantenimiento
                                                    ? colors.success
                                                    : colors.subText,
                                            }}
                                        >
                                            {panelAlquiler.contrato?.puedePagarMantenimiento
                                                ? '✓ Autorizado a pagar Mantenimiento'
                                                : '✕ Sin acceso a Mantenimiento'}
                                        </Text>
                                    </View>
                                </View>
                            </View>

                            {/* Comprobantes de alquiler pendientes de aprobación rápida */}
                            {pagosAlquilerPendientes.length > 0 && (
                                <View
                                    style={[
                                        styles.gasBreakdownBox,
                                        {
                                            backgroundColor: darkMode ? '#451a03' : '#FFFBEB',
                                            borderColor: colors.warning,
                                            marginTop: 12,
                                        },
                                    ]}
                                >
                                    <Text style={[styles.gasBreakdownTitle, { color: colors.warning }]}>
                                        Comprobantes de Alquiler por Validar ({pagosAlquilerPendientes.length}):
                                    </Text>
                                    {pagosAlquilerPendientes.map((pa) => {
                                        const urlImg = resolverUrlImagen(pa.comprobanteUrl);
                                        return (
                                            <View
                                                key={pa.id}
                                                style={[
                                                    styles.pendingRentRow,
                                                    { backgroundColor: colors.card, borderColor: colors.border },
                                                ]}
                                            >
                                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                                                            {pa.periodo} • {pa.nombreInquilino || 'Inquilino'}
                                                        </Text>
                                                        <Text style={{ fontSize: 11, color: colors.subText }}>
                                                            {pa.concepto} ({pa.metodoPago})
                                                        </Text>
                                                    </View>
                                                    <Text style={{ fontSize: 15, fontWeight: '900', color: colors.success }}>
                                                        {pa.moneda} {Number(pa.monto).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                                    </Text>
                                                </View>
                                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                                                    <TouchableOpacity
                                                        style={[styles.miniRentBtn, { backgroundColor: colors.success }]}
                                                        onPress={() => validarPagoAlquilerRapido(pa, 'APROBADO')}
                                                    >
                                                        <Feather name="check" size={13} color="#FFFFFF" />
                                                        <Text style={styles.miniRentBtnTxt}>Aprobar</Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        style={[styles.miniRentBtn, { backgroundColor: colors.danger }]}
                                                        onPress={() => validarPagoAlquilerRapido(pa, 'RECHAZADO')}
                                                    >
                                                        <Feather name="x" size={13} color="#FFFFFF" />
                                                        <Text style={styles.miniRentBtnTxt}>Rechazar</Text>
                                                    </TouchableOpacity>
                                                    {urlImg && (
                                                        <TouchableOpacity
                                                            style={[styles.miniRentBtn, { backgroundColor: colors.primarySoft }]}
                                                            onPress={() =>
                                                                setSoporteVisor({
                                                                    titulo: `Alquiler ${pa.periodo} • ${pa.moneda} ${Number(pa.monto).toLocaleString()}`,
                                                                    url: urlImg,
                                                                })
                                                            }
                                                        >
                                                            <Feather name="image" size={13} color={colors.primary} />
                                                            <Text style={[styles.miniRentBtnTxt, { color: colors.primary }]}>
                                                                Ver Voucher
                                                            </Text>
                                                        </TouchableOpacity>
                                                    )}
                                                </View>
                                            </View>
                                        );
                                    })}
                                </View>
                            )}

                            <View style={[styles.buttonsRow, { marginTop: 12 }]}>
                                <TouchableOpacity
                                    style={[styles.payPrimaryBtn, { backgroundColor: '#B45309' }]}
                                    onPress={abrirModalPagoAlquiler}
                                >
                                    <Feather name="plus-circle" size={17} color="#FFFFFF" />
                                    <Text style={styles.payPrimaryBtnText}>Registrar Cobro de Alquiler</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.secondaryDarkBtn,
                                        {
                                            backgroundColor: darkMode ? colors.inputBg : '#2D3E4E',
                                            borderColor: colors.border,
                                            borderWidth: darkMode ? 1 : 0,
                                        },
                                    ]}
                                    onPress={() => router.push('/(propietario)/mis-pagos')}
                                >
                                    <Feather name="file-text" size={16} color="#FFFFFF" />
                                    <Text style={styles.secondaryDarkBtnText}>
                                        Historial Privado ({panelAlquiler.pagosAlquiler.length})
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </>
                    )}
                </View>
            )}

            {/* SERVICIOS Y REPARACIONES EXTRAORDINARIAS */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: purpleAccent }]}>
                <View style={styles.headerRow}>
                    <View style={{ flex: 1 }}>
                        <Text style={[styles.tagBlue, { color: purpleAccent }]}>
                            SERVICIOS Y REPARACIONES EXTRAORDINARIAS
                        </Text>
                        <Text style={[styles.cardTitle, { color: colors.text }]}>
                            Cargos Especiales - Apto {miAptoReal}
                        </Text>
                    </View>
                    <View
                        style={[
                            styles.statusBadgeGreen,
                            { backgroundColor: tieneDeudaCargos ? colors.dangerBg : colors.successBg },
                        ]}
                    >
                        <Text
                            style={[
                                styles.statusBadgeText,
                                { color: tieneDeudaCargos ? colors.danger : colors.success },
                            ]}
                        >
                            {tieneDeudaCargos
                                ? `▲ PENDIENTE RD$ ${deudaTotalCargos.toLocaleString()}`
                                : '● SIN CARGOS PENDIENTES'}
                        </Text>
                    </View>
                </View>

                {misCargos.length === 0 ? (
                    <View
                        style={[
                            styles.upToDateBox,
                            { backgroundColor: colors.inputBg, borderColor: colors.border, marginBottom: 0 },
                        ]}
                    >
                        <Feather name="tool" size={18} color={purpleAccent} />
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.upToDateTitle, { color: colors.text }]}>
                                No hay reparaciones ni servicios especiales asignados
                            </Text>
                            <Text style={[styles.upToDateSub, { color: colors.subText }]}>
                                Cuando la administración emita un cargo externo (reparación de motor, portón, pintura, etc.), aparecerá aquí para pagarlo al instante.
                            </Text>
                        </View>
                    </View>
                ) : (
                    <View style={{ gap: 10 }}>
                        {misCargos.map((cargo) => {
                            const pagado = cargo.estado === 'PAGADO' || cargo.estado === 'EXONERADO';
                            const enRevision = cargo.estado === 'EN_REVISION';
                            const urlSoporte = resolverUrlImagen(cargo.soporteUrl);

                            return (
                                <View
                                    key={cargo.idCargoUnidad}
                                    style={[
                                        styles.cargoItemCard,
                                        {
                                            backgroundColor: colors.inputBg,
                                            borderColor: pagado ? colors.success : enRevision ? colors.warning : purpleAccent,
                                        },
                                    ]}
                                >
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={{ fontSize: 10, fontWeight: '800', color: purpleAccent }}>
                                                {cargo.categoria}
                                                {cargo.fechaLimite ? ` • Vence: ${cargo.fechaLimite}` : ''}
                                            </Text>
                                            <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginTop: 2 }}>
                                                {cargo.titulo}
                                            </Text>
                                            {cargo.descripcion ? (
                                                <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                                    {cargo.descripcion}
                                                </Text>
                                            ) : null}
                                        </View>
                                        <View style={{ alignItems: 'flex-end' }}>
                                            <Text style={{ fontSize: 16, fontWeight: '900', color: pagado ? colors.success : colors.text }}>
                                                RD$ {Number(pagado ? cargo.montoAsignado : cargo.montoPendiente).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                            </Text>
                                            <Text
                                                style={{
                                                    fontSize: 10,
                                                    fontWeight: '800',
                                                    marginTop: 2,
                                                    color: pagado ? colors.success : enRevision ? colors.warning : colors.danger,
                                                }}
                                            >
                                                {cargo.estado.replace('_', ' ')}
                                            </Text>
                                        </View>
                                    </View>

                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                                        {!pagado && (
                                            <TouchableOpacity
                                                style={[styles.cargoPayBtn, { backgroundColor: purpleAccent }]}
                                                onPress={() => abrirModalPago('EXTRA', Number(cargo.montoPendiente), undefined, cargo)}
                                            >
                                                <Feather name="upload" size={14} color="#FFFFFF" />
                                                <Text style={styles.cargoPayBtnTxt}>
                                                    {enRevision ? 'Enviar Nuevo Comprobante' : 'Pagar Servicio / Subir Voucher'}
                                                </Text>
                                            </TouchableOpacity>
                                        )}

                                        {urlSoporte && (
                                            <TouchableOpacity
                                                style={[styles.cargoSupportBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                                                onPress={() => setSoporteVisor({ titulo: cargo.titulo, url: urlSoporte })}
                                            >
                                                <Feather name="image" size={14} color={colors.primary} />
                                                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                                                    Ver Cotización
                                                </Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                )}
            </View>

            {/* MEDIDOR DE GAS GLP COMÚN */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: tealAccent }]}>
                <View style={styles.headerRow}>
                    <View>
                        <Text style={[styles.tagBlue, { color: tealAccent }]}>
                            MEDIDOR DE GAS GLP INDIVIDUAL (m³)
                        </Text>
                        <Text style={[styles.cardTitle, { color: colors.text }]}>
                            Estado de Consumo de Gas - Apto {miAptoReal}
                        </Text>
                    </View>
                    <View
                        style={[
                            styles.statusBadgeGreen,
                            {
                                backgroundColor:
                                    pagosEnRevisionGas > 0
                                        ? colors.warningBg
                                        : tieneDeudaGas
                                            ? colors.dangerBg
                                            : colors.successBg,
                            },
                        ]}
                    >
                        <Text
                            style={[
                                styles.statusBadgeText,
                                {
                                    color:
                                        pagosEnRevisionGas > 0
                                            ? colors.warning
                                            : tieneDeudaGas
                                                ? colors.danger
                                                : colors.success,
                                },
                            ]}
                        >
                            {pagosEnRevisionGas > 0
                                ? `● ${pagosEnRevisionGas} PAGO EN REVISIÓN`
                                : tieneDeudaGas
                                    ? `▲ DEBE RD$ ${deudaTotalGas.toLocaleString()}`
                                    : '● AL DÍA (SIN DEUDA)'}
                        </Text>
                    </View>
                </View>

                {tieneDeudaGas ? (
                    <View
                        style={[
                            styles.gasBreakdownBox,
                            { backgroundColor: darkMode ? '#451a03' : '#FFFBEB', borderColor: colors.warning },
                        ]}
                    >
                        <Text style={[styles.gasBreakdownTitle, { color: colors.warning }]}>
                            Tienes {facturasGasPendientes.length} lectura(s) de Gas GLP pendiente(s) de pago:
                        </Text>
                        {facturasGasPendientes.map((fg) => (
                            <View
                                key={fg.id}
                                style={[
                                    styles.gasInvoiceRow,
                                    { backgroundColor: colors.card, borderColor: colors.warningBg },
                                ]}
                            >
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.gasInvoiceDate, { color: colors.text }]}>
                                        Fecha de corte: {fg.fecha}
                                    </Text>
                                    <Text style={[styles.gasInvoiceReadings, { color: colors.subText }]}>
                                        Lectura Ant: {fg.lecturaAnterior} m³ → Act: {fg.lecturaActual} m³ (Consumo:{' '}
                                        {fg.consumoM3.toFixed(1)} m³)
                                    </Text>
                                </View>
                                <Text style={[styles.gasInvoiceTotal, { color: colors.warning }]}>
                                    RD$ {fg.totalPagar.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </Text>
                            </View>
                        ))}
                    </View>
                ) : (
                    <View
                        style={[
                            styles.upToDateBox,
                            { backgroundColor: darkMode ? '#042f2e' : '#F0FDFA', borderColor: tealAccent },
                        ]}
                    >
                        <Feather name="check-circle" size={18} color={tealAccent} />
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.upToDateTitle, { color: tealAccent }]}>
                                No debes ningún recibo de Gas GLP
                            </Text>
                            <Text style={[styles.upToDateSub, { color: tealAccent }]}>
                                {ultimaLecturaGas
                                    ? `Última lectura registrada (${ultimaLecturaGas.fecha}): ${ultimaLecturaGas.lecturaActual} m³ • Estado: ${ultimaLecturaGas.estado}`
                                    : 'Aún no tienes cargos de gas pendientes para tu unidad.'}
                            </Text>
                        </View>
                    </View>
                )}

                <TouchableOpacity
                    style={[styles.payGasBtn, { backgroundColor: '#0F766E' }]}
                    onPress={() => abrirModalPago('GAS')}
                >
                    <Feather name="upload" size={18} color="#FFFFFF" />
                    <Text style={styles.payPrimaryBtnText}>
                        {tieneDeudaGas
                            ? `Pagar Consumo de Gas GLP (RD$ ${deudaTotalGas.toLocaleString()})`
                            : 'Reportar Comprobante de Gas GLP'}
                    </Text>
                </TouchableOpacity>
            </View>

            {/* ========================================================================
                MODAL FASE 4: GESTIONAR INQUILINO & CONTRATO (SOLO PROPIETARIO)
               ======================================================================== */}
            <Modal
                visible={modalInquilinoVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setModalInquilinoVisible(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={[
                        styles.modalBackdrop,
                        { backgroundColor: darkMode ? 'rgba(0,0,0,0.8)' : 'rgba(15, 23, 42, 0.58)' },
                    ]}
                >
                    <View
                        style={[
                            styles.modalCard,
                            { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
                        ]}
                    >
                        <View style={styles.modalHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.modalTitle, { color: colors.text }]}>
                                    {panelAlquiler?.inquilino ? 'Configurar Mi Inquilino' : 'Crear Usuario de Inquilino'}
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                    Apto {miAptoReal} • 100% privado (el Admin no ve los datos de alquiler)
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setModalInquilinoVisible(false)}>
                                <Feather name="x" size={22} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                            <Text style={[styles.label, { color: colors.text }]}>Nombre Completo del Inquilino *</Text>
                            <TextInput
                                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                value={inqNombre}
                                onChangeText={setInqNombre}
                                placeholder="Ej: Carlos Méndez"
                                placeholderTextColor={colors.subText}
                            />

                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Usuario (App) *</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={inqUsername}
                                        onChangeText={setInqUsername}
                                        autoCapitalize="none"
                                        placeholder="ej: inq_b2"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Teléfono / WhatsApp</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={inqTelefono}
                                        onChangeText={setInqTelefono}
                                        keyboardType="phone-pad"
                                        placeholder="809-000-0000"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>
                                Contraseña de Acceso {panelAlquiler?.inquilino ? '(Vacío = mantener actual)' : '*'}
                            </Text>
                            <View style={[styles.passRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                <TextInput
                                    style={[styles.passInput, { color: colors.text }]}
                                    value={inqPassword}
                                    onChangeText={setInqPassword}
                                    secureTextEntry={!verInqPass}
                                    autoCapitalize="none"
                                    placeholder={panelAlquiler?.inquilino ? 'Nueva contraseña (opcional)' : 'Mínimo 4 caracteres'}
                                    placeholderTextColor={colors.subText}
                                />
                                <TouchableOpacity onPress={() => setVerInqPass(!verInqPass)}>
                                    <Feather name={verInqPass ? 'eye-off' : 'eye'} size={16} color={colors.subText} />
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>Moneda y Renta Mensual</Text>
                            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                                {(['RD$', 'US$'] as const).map((mon) => (
                                    <TouchableOpacity
                                        key={mon}
                                        style={[
                                            styles.choicePill,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border, justifyContent: 'center' },
                                            alqMoneda === mon && { backgroundColor: '#B45309', borderColor: '#B45309' },
                                        ]}
                                        onPress={() => setAlqMoneda(mon)}
                                    >
                                        <Text style={[styles.choicePillText, { color: alqMoneda === mon ? '#FFFFFF' : colors.text }]}>
                                            {mon}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                                <TextInput
                                    style={[
                                        styles.input,
                                        { flex: 1.5, marginBottom: 0, backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text },
                                    ]}
                                    keyboardType="numeric"
                                    value={alqMonto}
                                    onChangeText={setAlqMonto}
                                    placeholder="Ej: 25000"
                                    placeholderTextColor={colors.subText}
                                />
                                <TextInput
                                    style={[
                                        styles.input,
                                        { flex: 0.7, marginBottom: 0, backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text },
                                    ]}
                                    keyboardType="numeric"
                                    value={alqDiaCorte}
                                    onChangeText={setAlqDiaCorte}
                                    placeholder="Día (1-31)"
                                    placeholderTextColor={colors.subText}
                                />
                            </View>

                            <View style={[styles.switchBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                                <View style={{ flex: 1, paddingRight: 10 }}>
                                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: colors.primary }}>
                                        Permitir pagar Mantenimiento del Residencial
                                    </Text>
                                    <Text style={{ fontSize: 11, color: colors.text, marginTop: 2 }}>
                                        Si lo activas, tu inquilino verá los meses pendientes y podrá subir vouchers de mantenimiento directo al Administrador.
                                    </Text>
                                </View>
                                <Switch
                                    value={alqPuedeMant}
                                    onValueChange={setAlqPuedeMant}
                                    trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                    thumbColor="#FFFFFF"
                                />
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>
                                Instrucciones de Transferencia / Notas (Opcional)
                            </Text>
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        height: 68,
                                        paddingTop: 10,
                                        textAlignVertical: 'top',
                                        backgroundColor: colors.inputBg,
                                        borderColor: colors.border,
                                        color: colors.text,
                                    },
                                ]}
                                multiline
                                value={alqNotas}
                                onChangeText={setAlqNotas}
                                placeholder="Ej: Transferir a Banco Popular #123456789 antes del día 5"
                                placeholderTextColor={colors.subText}
                            />
                        </ScrollView>

                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                            {panelAlquiler?.inquilino && (
                                <TouchableOpacity
                                    style={[styles.deleteSmallBtn, { backgroundColor: colors.dangerBg }]}
                                    onPress={confirmarRevocarInquilino}
                                >
                                    <Feather name="trash-2" size={17} color={colors.danger} />
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity
                                style={[styles.cancelModalBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setModalInquilinoVisible(false)}
                            >
                                <Text style={[styles.cancelModalText, { color: colors.subText }]}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.submitModalBtn,
                                    { backgroundColor: '#B45309' },
                                    guardandoInquilino && { opacity: 0.7 },
                                ]}
                                disabled={guardandoInquilino}
                                onPress={() => void guardarInquilinoYContrato()}
                            >
                                <Feather name="check-circle" size={17} color="#FFFFFF" />
                                <Text style={styles.submitModalText}>
                                    {guardandoInquilino ? 'Guardando...' : 'Guardar Inquilino'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* ========================================================================
                MODAL FASE 4: REPORTAR O REGISTRAR PAGO DE ALQUILER (PRIVADO)
               ======================================================================== */}
            <Modal
                visible={modalPagoAlqVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setModalPagoAlqVisible(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={[
                        styles.modalBackdrop,
                        { backgroundColor: darkMode ? 'rgba(0,0,0,0.8)' : 'rgba(15, 23, 42, 0.58)' },
                    ]}
                >
                    <View
                        style={[
                            styles.modalCard,
                            { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
                        ]}
                    >
                        <View style={styles.modalHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.modalTitle, { color: colors.text }]}>
                                    {esInquilino ? 'Reportar Pago de Alquiler' : 'Registrar Cobro de Alquiler'}
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                    {esInquilino
                                        ? `Se enviará de forma privada a ${panelAlquiler?.nombrePropietario || 'tu propietario'}`
                                        : `Quedará aprobado en tu historial privado del Apto ${miAptoReal}`}
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setModalPagoAlqVisible(false)}>
                                <Feather name="x" size={22} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={{ maxHeight: 450 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <View style={{ flex: 1.2 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Mes / Período *</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={pagoAlqPeriodo}
                                        onChangeText={setPagoAlqPeriodo}
                                        placeholder="Ej: Diciembre 2026"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Monto ({monedaContrato}) *</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        keyboardType="numeric"
                                        value={pagoAlqMonto}
                                        onChangeText={setPagoAlqMonto}
                                        placeholder="0.00"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>Método de Pago</Text>
                            <View style={styles.pillGroup}>
                                {(['TRANSFERENCIA', 'EFECTIVO'] as const).map((m) => (
                                    <TouchableOpacity
                                        key={m}
                                        style={[
                                            styles.choicePill,
                                            { flex: 1, alignItems: 'center', backgroundColor: colors.inputBg, borderColor: colors.border },
                                            pagoAlqMetodo === m && { backgroundColor: '#B45309', borderColor: '#B45309' },
                                        ]}
                                        onPress={() => setPagoAlqMetodo(m)}
                                    >
                                        <Text style={[styles.choicePillText, { color: pagoAlqMetodo === m ? '#FFFFFF' : colors.text }]}>
                                            {m}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>Concepto / Referencia</Text>
                            <TextInput
                                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                value={pagoAlqConcepto}
                                onChangeText={setPagoAlqConcepto}
                                placeholder="Ej: Alquiler Diciembre 2026 - Ref #8841"
                                placeholderTextColor={colors.subText}
                            />

                            {!esInquilino && (
                                <>
                                    <Text style={[styles.label, { color: colors.text }]}>Nota privada (Opcional)</Text>
                                    <TextInput
                                        style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                        value={pagoAlqNotaProp}
                                        onChangeText={setPagoAlqNotaProp}
                                        placeholder="Ej: Recibido en efectivo"
                                        placeholderTextColor={colors.subText}
                                    />
                                </>
                            )}

                            <TouchableOpacity
                                style={[styles.uploadBox, { backgroundColor: colors.inputBg, borderColor: amberAccent }]}
                                onPress={() => void seleccionarImagenGenerica(setPagoAlqVoucherUri)}
                            >
                                <Feather name="image" size={19} color={amberAccent} />
                                <Text style={[styles.uploadTitle, { color: amberAccent }]}>
                                    {pagoAlqVoucherUri ? 'Cambiar Comprobante de Alquiler ✓' : 'Adjuntar Foto / Voucher del Alquiler'}
                                </Text>
                            </TouchableOpacity>

                            {pagoAlqVoucherUri && (
                                <View style={[styles.previewImageContainer, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <Image source={{ uri: pagoAlqVoucherUri }} style={styles.previewImage} resizeMode="contain" />
                                    <TouchableOpacity
                                        style={[styles.removeImageXBtn, { backgroundColor: colors.danger }]}
                                        onPress={() => setPagoAlqVoucherUri(null)}
                                    >
                                        <Feather name="x" size={14} color="#FFFFFF" />
                                    </TouchableOpacity>
                                </View>
                            )}
                        </ScrollView>

                        <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
                            <TouchableOpacity
                                style={[styles.cancelModalBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setModalPagoAlqVisible(false)}
                            >
                                <Text style={[styles.cancelModalText, { color: colors.subText }]}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.submitModalBtn,
                                    { backgroundColor: '#B45309' },
                                    enviandoPagoAlq && { opacity: 0.7 },
                                ]}
                                disabled={enviandoPagoAlq}
                                onPress={() => void confirmarPagoAlquiler()}
                            >
                                <Feather name="check-circle" size={17} color="#FFFFFF" />
                                <Text style={styles.submitModalText}>
                                    {enviandoPagoAlq
                                        ? 'Guardando...'
                                        : esInquilino
                                            ? 'Enviar al Propietario'
                                            : 'Registrar Cobro'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL DE REGISTRO DE PAGO DEL RESIDENCIAL */}
            <Modal visible={modalVisible} transparent animationType="fade">
                <View
                    style={[
                        styles.modalBackdrop,
                        { backgroundColor: darkMode ? 'rgba(0,0,0,0.8)' : 'rgba(15, 23, 42, 0.55)' },
                    ]}
                >
                    <View
                        style={[
                            styles.modalCard,
                            { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
                        ]}
                    >
                        <View style={styles.modalHeader}>
                            <View>
                                <Text style={[styles.modalTitle, { color: colors.text }]}>
                                    Registrar Pago / Subir Voucher
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                    Unidad: Apto {miAptoReal} • {nombrePropietarioReal}
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setModalVisible(false)}>
                                <Feather name="x" size={22} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView style={{ maxHeight: 470 }} showsVerticalScrollIndicator={false}>
                            <Text style={[styles.label, { color: colors.text }]}>¿Qué cuenta deseas pagar?</Text>
                            <View style={styles.pillGroup}>
                                {(puedeVerYPagarMant
                                        ? [
                                            { id: 'MANTENIMIENTO', label: 'Mantenimiento' },
                                            { id: 'EXTRA', label: 'Servicio / Rep.' },
                                            { id: 'GAS', label: 'Gas GLP' },
                                        ]
                                        : [
                                            { id: 'EXTRA', label: 'Servicio / Rep.' },
                                            { id: 'GAS', label: 'Gas GLP' },
                                        ]
                                ).map((c) => (
                                    <TouchableOpacity
                                        key={c.id}
                                        style={[
                                            styles.choicePill,
                                            { backgroundColor: colors.inputBg, borderColor: colors.border },
                                            cuentaSeleccionada === c.id && {
                                                backgroundColor: colors.primary,
                                                borderColor: colors.primary,
                                            },
                                        ]}
                                        onPress={() => abrirModalPago(c.id as any)}
                                    >
                                        <Text
                                            style={[
                                                styles.choicePillText,
                                                { color: colors.text },
                                                cuentaSeleccionada === c.id && { color: '#FFFFFF' },
                                            ]}
                                        >
                                            {c.label}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {cuentaSeleccionada === 'EXTRA' && cargosPendientes.length > 0 && (
                                <View style={{ marginBottom: 12 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>
                                        Seleccionar Cargo / Reparación:
                                    </Text>
                                    <View style={styles.pillGroup}>
                                        {cargosPendientes.map((cg) => {
                                            const activo = cargoUnidadSeleccionado?.idCargoUnidad === cg.idCargoUnidad;
                                            return (
                                                <TouchableOpacity
                                                    key={cg.idCargoUnidad}
                                                    style={[
                                                        styles.quickMonthBtn,
                                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                                        activo && { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                                                    ]}
                                                    onPress={() => {
                                                        setCargoUnidadSeleccionado(cg);
                                                        setMontoPago(Number(cg.montoPendiente || cg.montoAsignado).toFixed(2));
                                                        setEtiquetaVoucher(`Pago ${cg.titulo} - Apto ${miAptoReal}`);
                                                    }}
                                                >
                                                    <Text style={[styles.quickMonthTxt, { color: activo ? colors.primary : colors.text }]}>
                                                        {cg.titulo} (RD$ {Number(cg.montoPendiente).toLocaleString()})
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                </View>
                            )}

                            {puedeVerYPagarMant && cuentaSeleccionada === 'MANTENIMIENTO' && mesesAdeudados.length > 0 && (
                                <View style={{ marginBottom: 12 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>
                                        Seleccionar Mes a Pagar:
                                    </Text>
                                    <View style={styles.pillGroup}>
                                        <TouchableOpacity
                                            style={[
                                                styles.quickMonthBtn,
                                                { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                                            ]}
                                            onPress={() => {
                                                setMontoPago(deudaTotalMant.toFixed(2));
                                                setEtiquetaVoucher(
                                                    `Pago Total Mantenimiento (${mesesAdeudados.map((m) => m.mesAnio).join(', ')}) - Apto ${miAptoReal}`
                                                );
                                            }}
                                        >
                                            <Text style={[styles.quickMonthTxt, { color: colors.primary }]}>
                                                Todo (RD$ {deudaTotalMant.toLocaleString()})
                                            </Text>
                                        </TouchableOpacity>

                                        {mesesAdeudados.map((m) => (
                                            <TouchableOpacity
                                                key={m.mesAnio}
                                                style={[
                                                    styles.quickMonthBtn,
                                                    {
                                                        backgroundColor: colors.primarySoft,
                                                        borderColor: colors.primary,
                                                    },
                                                ]}
                                                onPress={() => {
                                                    setMontoPago(m.montoPendienteDeEsteMes.toFixed(2));
                                                    setEtiquetaVoucher(
                                                        `Pago Mantenimiento ${m.mesAnio} - Apto ${miAptoReal}`
                                                    );
                                                }}
                                            >
                                                <Text style={[styles.quickMonthTxt, { color: colors.primary }]}>
                                                    {m.mesAnio} (RD$ {m.montoPendienteDeEsteMes.toLocaleString()})
                                                </Text>
                                            </TouchableOpacity>
                                        ))}
                                    </View>
                                </View>
                            )}

                            <Text style={[styles.label, { color: colors.text }]}>2. Método de Pago</Text>
                            <View style={styles.pillGroup}>
                                {(['TRANSFERENCIA', 'EFECTIVO'] as const).map((m) => (
                                    <TouchableOpacity
                                        key={m}
                                        style={[
                                            styles.choicePill,
                                            {
                                                flex: 1,
                                                alignItems: 'center',
                                                backgroundColor: colors.inputBg,
                                                borderColor: colors.border,
                                            },
                                            metodoPago === m && {
                                                backgroundColor: colors.primary,
                                                borderColor: colors.primary,
                                            },
                                        ]}
                                        onPress={() => setMetodoPago(m)}
                                    >
                                        <Text
                                            style={[
                                                styles.choicePillText,
                                                { color: colors.text },
                                                metodoPago === m && { color: '#FFFFFF' },
                                            ]}
                                        >
                                            {m}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                                <TouchableOpacity
                                    style={[
                                        styles.choicePill,
                                        {
                                            flex: 1,
                                            alignItems: 'center',
                                            backgroundColor: colors.inputBg,
                                            borderColor: colors.border,
                                            opacity: 0.7,
                                        },
                                    ]}
                                    onPress={() =>
                                        ResiAlert.info(
                                            'Pago con Tarjeta (Próximamente)',
                                            'Muy pronto podrás pagar directamente con tu tarjeta de crédito o débito desde ResiFlow con confirmación automática.'
                                        )
                                    }
                                >
                                    <Text style={[styles.choicePillText, { color: colors.subText }]}>
                                        💳 TARJETA
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 12 }}>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>Monto Pagado (RD$)</Text>
                                    <TextInput
                                        style={[
                                            styles.input,
                                            {
                                                backgroundColor: colors.inputBg,
                                                borderColor: colors.border,
                                                color: colors.text,
                                            },
                                        ]}
                                        keyboardType="numeric"
                                        value={montoPago}
                                        onChangeText={setMontoPago}
                                        placeholder="0.00"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                                <View style={{ flex: 1.3 }}>
                                    <Text style={[styles.label, { color: colors.text }]}>
                                        No. Confirmación / Ref
                                    </Text>
                                    <TextInput
                                        style={[
                                            styles.input,
                                            {
                                                backgroundColor: colors.inputBg,
                                                borderColor: colors.border,
                                                color: colors.text,
                                            },
                                        ]}
                                        value={confirmacionNo}
                                        onChangeText={setConfirmacionNo}
                                        placeholder="Opcional"
                                        placeholderTextColor={colors.subText}
                                    />
                                </View>
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>
                                Concepto / Detalle del Pago
                            </Text>
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        backgroundColor: colors.inputBg,
                                        borderColor: colors.border,
                                        color: colors.text,
                                    },
                                ]}
                                value={etiquetaVoucher}
                                onChangeText={setEtiquetaVoucher}
                            />

                            <TouchableOpacity
                                style={[
                                    styles.uploadBox,
                                    { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                                ]}
                                onPress={() => void seleccionarImagenGenerica(setImagenVoucherUri)}
                            >
                                <Feather name="image" size={20} color={colors.primary} />
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.uploadTitle, { color: colors.primary }]}>
                                        {imagenVoucherUri
                                            ? 'Cambiar Captura del Comprobante'
                                            : 'Adjuntar Foto / Captura del Voucher'}
                                    </Text>
                                </View>
                            </TouchableOpacity>

                            {imagenVoucherUri && (
                                <View
                                    style={[
                                        styles.previewImageContainer,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                    ]}
                                >
                                    <Image
                                        source={{ uri: imagenVoucherUri }}
                                        style={styles.previewImage}
                                        resizeMode="contain"
                                    />
                                    <TouchableOpacity
                                        style={[styles.removeImageXBtn, { backgroundColor: colors.danger }]}
                                        onPress={() => setImagenVoucherUri(null)}
                                    >
                                        <Feather name="x" size={14} color="#FFFFFF" />
                                    </TouchableOpacity>
                                </View>
                            )}
                        </ScrollView>

                        <View style={{ flexDirection: 'row', gap: 12, marginTop: 10 }}>
                            <TouchableOpacity
                                style={[styles.cancelModalBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setModalVisible(false)}
                            >
                                <Text style={[styles.cancelModalText, { color: colors.subText }]}>
                                    Cancelar
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.submitModalBtn,
                                    { backgroundColor: colors.primary },
                                    enviandoPago && { opacity: 0.7 },
                                ]}
                                disabled={enviandoPago}
                                onPress={() => void confirmarPagoPropietario()}
                            >
                                <Feather name="check-circle" size={18} color="#FFFFFF" />
                                <Text style={styles.submitModalText}>
                                    {enviandoPago ? 'Enviando...' : 'Enviar para Validación'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* VISOR DE COTIZACIÓN / SOPORTE / VOUCHER ALQUILER */}
            <Modal
                visible={soporteVisor !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setSoporteVisor(null)}
            >
                <View style={styles.lightboxBackdrop}>
                    <View style={styles.lightboxHeader}>
                        <Text style={styles.lightboxTitle}>{soporteVisor?.titulo}</Text>
                        <TouchableOpacity style={styles.lightboxClose} onPress={() => setSoporteVisor(null)}>
                            <Feather name="x" size={22} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                    {soporteVisor?.url ? (
                        <Image
                            source={{ uri: soporteVisor.url }}
                            style={{ flex: 1, width: '100%', marginVertical: 16 }}
                            resizeMode="contain"
                        />
                    ) : null}
                </View>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: 24, paddingBottom: 48, gap: 20 },
    card: { borderRadius: 18, padding: 22, borderWidth: 1 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
    tagBlue: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
    cardTitle: { fontSize: 20, fontWeight: '800', marginTop: 4 },
    statusBadgeGreen: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
    statusBadgeText: { fontSize: 11, fontWeight: '800' },
    metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
    metricBox: { flex: 1, minWidth: 190, padding: 16, borderRadius: 14, borderWidth: 1 },
    metricLabel: { fontSize: 12, fontWeight: '700' },
    metricVal: { fontSize: 22, fontWeight: '900', marginVertical: 4 },
    metricSub: { fontSize: 11, fontWeight: '600' },
    infoNoteBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 },
    tenantSummaryCard: { borderRadius: 14, borderWidth: 1, padding: 14 },
    smallActionPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    metaChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
    pendingRentRow: { borderRadius: 12, borderWidth: 1, padding: 12 },
    miniRentBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8 },
    miniRentBtnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
    debtBreakdownBox: { borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 16, gap: 10 },
    debtHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    debtHeaderTitle: { fontSize: 13, fontWeight: '800' },
    debtMonthRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 10, borderWidth: 1 },
    debtMonthName: { fontSize: 13, fontWeight: '800' },
    debtMonthDesc: { fontSize: 11, marginTop: 2 },
    debtMonthAmount: { fontSize: 14, fontWeight: '900' },
    paySingleMonthBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
    paySingleMonthTxt: { fontSize: 10, fontWeight: '800' },
    cargoItemCard: { borderWidth: 1, borderRadius: 14, padding: 14 },
    cargoPayBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10 },
    cargoPayBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    cargoSupportBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
    upToDateBox: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 16 },
    upToDateTitle: { fontSize: 13, fontWeight: '800' },
    upToDateSub: { fontSize: 12, marginTop: 2 },
    pendingReviewBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, marginBottom: 16 },
    pendingReviewText: { fontSize: 12, fontWeight: '700', flex: 1 },
    gasBreakdownBox: { borderWidth: 1, borderRadius: 14, padding: 16, marginBottom: 16, gap: 10 },
    gasBreakdownTitle: { fontSize: 13, fontWeight: '800' },
    gasInvoiceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 10, borderWidth: 1 },
    gasInvoiceDate: { fontSize: 13, fontWeight: '800' },
    gasInvoiceReadings: { fontSize: 11, marginTop: 2 },
    gasInvoiceTotal: { fontSize: 15, fontWeight: '900' },
    buttonsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    payPrimaryBtn: { flex: 1.2, minWidth: 230, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    payPrimaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    secondaryDarkBtn: { flex: 1, minWidth: 210, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    secondaryDarkBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    payGasBtn: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    modalBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
    modalCard: { width: '100%', maxWidth: 520, borderRadius: 20, padding: 24 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    modalTitle: { fontSize: 18, fontWeight: '800' },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
    pillGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
    choicePill: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
    choicePillText: { fontSize: 11, fontWeight: '800' },
    quickMonthBtn: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
    quickMonthTxt: { fontSize: 11, fontWeight: '800' },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 42, fontSize: 13, marginBottom: 12, outlineStyle: 'none' } as any,
    passRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 42, marginBottom: 12, gap: 8 },
    passInput: { flex: 1, height: '100%', fontSize: 13, outlineStyle: 'none' } as any,
    switchBox: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 },
    deleteSmallBtn: { width: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    uploadBox: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 14, marginBottom: 12 },
    uploadTitle: { fontSize: 13, fontWeight: '700' },
    previewImageContainer: { position: 'relative', width: '100%', height: 130, borderRadius: 10, borderWidth: 1, marginBottom: 12, overflow: 'hidden' },
    previewImage: { width: '100%', height: '100%' },
    removeImageXBtn: { position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4 },
    cancelModalBtn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    cancelModalText: { fontSize: 14, fontWeight: '700' },
    submitModalBtn: { flex: 1.5, paddingVertical: 13, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    submitModalText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    lightboxBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.92)', padding: 24, justifyContent: 'space-between' },
    lightboxHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    lightboxTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', flex: 1, paddingRight: 10 },
    lightboxClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
});