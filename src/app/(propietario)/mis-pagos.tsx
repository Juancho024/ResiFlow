import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    TextInput,
    StyleSheet,
    Platform,
    Image,
    ActivityIndicator,
    Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { SessionStore, ResiAlert, UserSession } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;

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

const normalizarTexto = (txt: string | undefined | null): string =>
    String(txt || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase();

const resolverTipoCuenta = (v: any): 'MANTENIMIENTO' | 'GAS' | 'EXTRAORDINARIO' => {
    const raw = String(v?.tipoCuenta || '').toUpperCase().trim();
    if (raw === 'EXTRAORDINARIO' || v?.idCargoUnidad) return 'EXTRAORDINARIO';
    if (raw === 'GAS' || String(v?.concepto || '').toLowerCase().includes('gas')) return 'GAS';
    return 'MANTENIMIENTO';
};

export default function MisPagosScreen() {
    const router = useRouter();
    const [session, setSession] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const esInquilino = session?.rol === 'INQUILINO';
    const miAptoSesion = session?.unidad?.replace('Apto. ', '').trim() || 'A-1';

    const { colors, darkMode } = useAppTheme();
    const amberAccent = darkMode ? '#FBBF24' : '#B45309';

    // Selector principal: Pagos del Residencial vs Alquiler Privado
    const [vistaActiva, setVistaActiva] = useState<'RESIDENCIAL' | 'ALQUILER'>('RESIDENCIAL');

    const [cargando, setCargando] = useState(true);
    const [guardandoEdicion, setGuardandoEdicion] = useState(false);
    const [miAptoReal, setMiAptoReal] = useState(miAptoSesion);
    const [idPropietarioBD, setIdPropietarioBD] = useState<number | null>(null);
    const [abonadoPerfilBD, setAbonadoPerfilBD] = useState<number>(0);
    const [gasPagadoTablaBD, setGasPagadoTablaBD] = useState<number>(0);
    const [pagosBD, setPagosBD] = useState<any[]>([]);

    // FASE 4: Estado de Alquiler Privado y permiso de mantenimiento para Inquilino
    const [pagosAlquiler, setPagosAlquiler] = useState<any[]>([]);
    const [monedaAlquiler, setMonedaAlquiler] = useState('RD$');
    const [nombrePropietarioAlq, setNombrePropietarioAlq] = useState('');
    const [inquilinoPuedeMant, setInquilinoPuedeMant] = useState(false);

    const [filtro, setFiltro] = useState<'TODOS' | 'MANTENIMIENTO' | 'EXTRAORDINARIO' | 'GAS'>('TODOS');
    const [filtroAlquiler, setFiltroAlquiler] = useState<'TODOS' | 'PENDIENTE_VALIDACION' | 'APROBADO' | 'RECHAZADO'>('TODOS');
    const [busquedaMes, setBusquedaMes] = useState('');

    const [voucherEnVisor, setVoucherEnVisor] = useState<any | null>(null);

    // Modal Editar Pago (funciona para Residencial y Alquiler)
    const [modalEditarVisible, setModalEditarVisible] = useState(false);
    const [editandoEsAlquiler, setEditandoEsAlquiler] = useState(false);
    const [pagoEditando, setPagoEditando] = useState<any | null>(null);
    const [editPeriodo, setEditPeriodo] = useState('');
    const [editMetodo, setEditMetodo] = useState<'TRANSFERENCIA' | 'EFECTIVO'>('TRANSFERENCIA');
    const [editMonto, setEditMonto] = useState('');
    const [editConcepto, setEditConcepto] = useState('');
    const [editVoucherUri, setEditVoucherUri] = useState<string | null>(null);

    // Modal Rechazar Alquiler con motivo (Propietario)
    const [modalRechazoAlq, setModalRechazoAlq] = useState<any | null>(null);
    const [motivoRechazoAlq, setMotivoRechazoAlq] = useState('');
    const [procesandoAlq, setProcesandoAlq] = useState(false);

    useEffect(() => {
        const currentSession = SessionStore.getSession();
        if (currentSession) {
            setSession(currentSession);
        }
        void cargarMiHistorial();
    }, []);

    const cargarMiHistorial = async () => {
        setCargando(true);
        const headers = SessionStore.getAuthHeaders();
        const soyInquilino = SessionStore.getSession()?.rol === 'INQUILINO';

        try {
            const [resProp, resPagos, resGas, resAlq] = await Promise.all([
                soyInquilino
                    ? Promise.resolve(null)
                    : fetch(`${API_BASE}/propietarios?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/pagos?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/registro-gas?idResidencial=${idResidencial}`, { headers }).catch(() => null),
                fetch(`${API_BASE}/alquiler/panel`, { headers }).catch(() => null),
            ]);

            if (
                (resProp && SessionStore.handleUnauthorized(resProp.status, router)) ||
                (resPagos && SessionStore.handleUnauthorized(resPagos.status, router)) ||
                (resGas && SessionStore.handleUnauthorized(resGas.status, router)) ||
                (resAlq && SessionStore.handleUnauthorized(resAlq.status, router))
            ) {
                return;
            }

            const props = resProp?.ok ? await resProp.json() : [];
            const allPagos = resPagos?.ok ? await resPagos.json() : [];
            const allGas = resGas?.ok ? await resGas.json() : [];

            let aptoDesdePanel: string | null = null;
            if (resAlq?.ok) {
                const panelData = await resAlq.json();
                setPagosAlquiler(Array.isArray(panelData?.pagosAlquiler) ? panelData.pagosAlquiler : []);
                setMonedaAlquiler(panelData?.contrato?.moneda || 'RD$');
                setNombrePropietarioAlq(panelData?.nombrePropietario || '');
                setInquilinoPuedeMant(Boolean(soyInquilino && panelData?.mantenimiento?.autorizado));
                if (panelData?.apto) aptoDesdePanel = panelData.apto;
                if (panelData?.idPropietario) setIdPropietarioBD(panelData.idPropietario);
            }

            const aptoBuscadoNorm = normalizarTexto(aptoDesdePanel || miAptoSesion);
            const nombreBuscado = String(session?.nombre || '').trim().toLowerCase();

            const miInfo = soyInquilino
                ? null
                : props.find((p: any) => {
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

            const aptoOficial = miInfo
                ? miInfo.apto || miInfo.numApto || miAptoSesion
                : aptoDesdePanel || miAptoSesion;
            const aptoOficialNorm = normalizarTexto(aptoOficial);

            setMiAptoReal(aptoOficial);

            if (miInfo) {
                setIdPropietarioBD(miInfo.id);
                setAbonadoPerfilBD(parseFloat(String(miInfo.totalAbonado ?? miInfo.totalabonado ?? 0)) || 0);
            }

            const misPagos = (soyInquilino
                    ? allPagos
                    : allPagos.filter((p: any) => {
                        const coincideId = miInfo && Number(p.idPropietario) === Number(miInfo.id);
                        const conceptoNorm = normalizarTexto(p.concepto);
                        const coincideAptoEnConcepto =
                            aptoOficialNorm && conceptoNorm.includes(`APTO${aptoOficialNorm}`);
                        return coincideId || coincideAptoEnConcepto;
                    })
            )
                .map((p: any) => ({ ...p, tipoCuentaNorm: resolverTipoCuenta(p) }))
                .sort((a: any, b: any) => b.id - a.id);

            setPagosBD(misPagos);

            const sumaTablaGas = allGas
                .filter(
                    (rg: any) =>
                        normalizarTexto(rg.apto) === aptoOficialNorm &&
                        String(rg.estado || '').toUpperCase() === 'PAGADO'
                )
                .reduce(
                    (acc: number, rg: any) =>
                        acc + (parseFloat(rg.totalPagar ?? rg.totalapagar ?? 0) || 0),
                    0
                );

            setGasPagadoTablaBD(sumaTablaGas);
        } catch (error) {
            console.error('Error trayendo historial:', error);
        } finally {
            setCargando(false);
        }
    };

    const abrirModalEditar = (pago: any, esAlquiler = false) => {
        if (String(pago.estado || '').toUpperCase() === 'APROBADO') {
            ResiAlert.info(
                'Recibo Certificado',
                esAlquiler
                    ? 'Este pago de alquiler ya fue aprobado por el propietario.'
                    : 'Este pago ya fue aprobado por la administración y no puede modificarse.'
            );
            return;
        }
        setEditandoEsAlquiler(esAlquiler);
        setPagoEditando(pago);
        const esEfectivo = String(pago.metodoPago || '').toUpperCase().includes('EFECTIVO');
        setEditMetodo(esEfectivo ? 'EFECTIVO' : 'TRANSFERENCIA');
        setEditMonto(String(pago.monto ?? ''));
        setEditConcepto(String(pago.concepto ?? ''));
        setEditPeriodo(String(pago.periodo ?? ''));
        setEditVoucherUri(resolverUrlImagen(pago.comprobanteUrl ?? pago.comprobanteImg));
        setModalEditarVisible(true);
    };

    const seleccionarImagenEdicion = async () => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*';
            input.onchange = (e: any) => {
                const file = e.target?.files?.[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = () => setEditVoucherUri(reader.result as string);
                    reader.readAsDataURL(file);
                }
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
                    ResiAlert.warning(
                        'Permiso Requerido',
                        'Necesitamos acceso a tu galería para actualizar la imagen del comprobante.'
                    );
                    return;
                }

                const result = await ImagePicker.launchImageLibraryAsync({
                    mediaTypes: ['images'],
                    allowsEditing: true,
                    quality: 0.7,
                    base64: true,
                });

                if (!result.canceled && result.assets && result.assets[0].base64) {
                    setEditVoucherUri(`data:image/jpeg;base64,${result.assets[0].base64}`);
                    ResiAlert.toast('Comprobante adjuntado con éxito', 'SUCCESS');
                }
            } catch (err) {
                console.error('Error seleccionando imagen:', err);
                ResiAlert.error('Error', 'No se pudo abrir la galería de fotos.');
            }
        }
    };

    const guardarEdicionPago = async () => {
        if (!pagoEditando) return;
        const montoNum = parseFloat(editMonto) || 0;
        if (montoNum <= 0 || !editConcepto.trim()) {
            ResiAlert.warning(
                'Datos Incompletos',
                'Por favor ingresa un monto mayor a 0.00 y escribe el concepto del pago.'
            );
            return;
        }

        setGuardandoEdicion(true);
        const base64Nuevo = extraerBase64Nuevo(editVoucherUri);

        try {
            if (editandoEsAlquiler) {
                const payloadAlq: Record<string, any> = {
                    monto: montoNum,
                    metodoPago: editMetodo,
                    periodo: editPeriodo.trim() || pagoEditando.periodo,
                    concepto: editConcepto.trim(),
                };
                if (base64Nuevo) payloadAlq.comprobanteImgBase64 = base64Nuevo;
                else if (editVoucherUri === null && pagoEditando.comprobanteUrl) payloadAlq.comprobanteUrl = '';

                const res = await fetch(`${API_BASE}/alquiler/pagos/${pagoEditando.id}`, {
                    method: 'PUT',
                    headers: SessionStore.getAuthHeaders(true),
                    body: JSON.stringify(payloadAlq),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;

                if (res.ok) {
                    setModalEditarVisible(false);
                    await cargarMiHistorial();
                    ResiAlert.success(
                        'Alquiler Actualizado',
                        'El comprobante fue actualizado y enviado nuevamente al propietario.'
                    );
                } else {
                    const err = await res.json().catch(() => null);
                    ResiAlert.error('No se pudo actualizar', err?.message || 'Error actualizando el pago.');
                }
            } else {
                const payload: Record<string, any> = {
                    id: pagoEditando.id,
                    idResidencial: pagoEditando.idResidencial || idResidencial,
                    idPropietario: pagoEditando.idPropietario || idPropietarioBD,
                    monto: montoNum,
                    metodoPago: editMetodo,
                    concepto: editConcepto.trim(),
                    tipoCuenta: pagoEditando.tipoCuentaNorm || pagoEditando.tipoCuenta || 'MANTENIMIENTO',
                    idCargoUnidad: pagoEditando.idCargoUnidad ?? null,
                    estado: 'PENDIENTE_VALIDACION',
                    fechaPago: pagoEditando.fechaPago || new Date().toISOString(),
                };

                if (base64Nuevo) {
                    payload.comprobanteImg = base64Nuevo;
                } else if (editVoucherUri === null && pagoEditando.comprobanteUrl) {
                    payload.comprobanteUrl = '';
                } else if (pagoEditando.comprobanteUrl) {
                    payload.comprobanteUrl = pagoEditando.comprobanteUrl;
                }

                const res = await fetch(`${API_BASE}/pagos/${pagoEditando.id}`, {
                    method: 'PUT',
                    headers: SessionStore.getAuthHeaders(true),
                    body: JSON.stringify(payload),
                });

                if (SessionStore.handleUnauthorized(res.status, router)) return;

                if (res.ok) {
                    setModalEditarVisible(false);
                    await cargarMiHistorial();
                    ResiAlert.success(
                        'Pago Enviado a Validación',
                        'Los cambios fueron guardados y el recibo se envió nuevamente a validación por el administrador.'
                    );
                } else {
                    const errData = await res.json().catch(() => null);
                    ResiAlert.error(
                        'No se pudo actualizar',
                        errData?.message || 'El servidor rechazó la modificación del pago. Intenta nuevamente.'
                    );
                }
            }
        } catch (error) {
            console.error('Error actualizando pago:', error);
            ResiAlert.error('Error de Conexión', 'No pudimos conectar con el servidor al actualizar tu pago.');
        } finally {
            setGuardandoEdicion(false);
        }
    };

    const eliminarMiPago = (pago: any, esAlquiler = false) => {
        if (!esAlquiler && String(pago.estado || '').toUpperCase() === 'APROBADO') {
            ResiAlert.info(
                'Recibo Certificado',
                'Este pago ya fue aprobado por la administración y no puede eliminarse.'
            );
            return;
        }
        if (esAlquiler && esInquilino && String(pago.estado || '').toUpperCase() === 'APROBADO') {
            ResiAlert.info(
                'Recibo Aprobado',
                'Este recibo de alquiler ya fue aprobado por el propietario.'
            );
            return;
        }

        ResiAlert.confirm({
            titulo: esAlquiler ? 'Eliminar Pago de Alquiler' : 'Eliminar Recibo de Pago',
            mensaje: `¿Estás seguro de que deseas eliminar el recibo #${pago.id} por ${pago.moneda || 'RD$'} ${Number(pago.monto).toLocaleString('en-US', { minimumFractionDigits: 2 })}?`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                try {
                    const url = esAlquiler
                        ? `${API_BASE}/alquiler/pagos/${pago.id}`
                        : `${API_BASE}/pagos/${pago.id}`;
                    const res = await fetch(url, {
                        method: 'DELETE',
                        headers: SessionStore.getAuthHeaders(),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;
                    if (res.ok) {
                        await cargarMiHistorial();
                        ResiAlert.success('Recibo Eliminado', `El recibo #${pago.id} fue eliminado correctamente.`);
                    } else {
                        const errData = await res.json().catch(() => null);
                        ResiAlert.error('No se pudo eliminar', errData?.message || 'El servidor rechazó la eliminación.');
                    }
                } catch {
                    ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
                }
            },
        });
    };

    const actualizarEstadoAlquilerPropietario = async (
        pago: any,
        nuevoEstado: 'APROBADO' | 'RECHAZADO',
        nota?: string
    ) => {
        setProcesandoAlq(true);
        try {
            const res = await fetch(`${API_BASE}/alquiler/pagos/${pago.id}`, {
                method: 'PUT',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    estado: nuevoEstado,
                    notaPropietario: nota || undefined,
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setModalRechazoAlq(null);
                setMotivoRechazoAlq('');
                await cargarMiHistorial();
                ResiAlert.toast(
                    nuevoEstado === 'APROBADO' ? 'Pago de alquiler aprobado ✓' : 'Comprobante de alquiler rechazado',
                    nuevoEstado === 'APROBADO' ? 'SUCCESS' : 'INFO'
                );
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo actualizar el pago de alquiler.');
            }
        } catch {
            ResiAlert.error('Error de Conexión', 'No se pudo conectar con el servidor.');
        } finally {
            setProcesandoAlq(false);
        }
    };

    // Filtros Residencial
    const filtrados = pagosBD.filter((v) => {
        const tipo = v.tipoCuentaNorm || resolverTipoCuenta(v);
        const cumpleCuenta = filtro === 'TODOS' ? true : tipo === filtro;
        const texto = busquedaMes.toLowerCase();
        const fechaTxt = v.fechaPago?.split('T')[0] || '';
        const cumpleBusqueda =
            !texto ||
            String(v.concepto || '').toLowerCase().includes(texto) ||
            String(v.metodoPago || '').toLowerCase().includes(texto) ||
            String(tipo).toLowerCase().includes(texto) ||
            fechaTxt.includes(texto);

        return cumpleCuenta && cumpleBusqueda;
    });

    // Filtros Alquiler Privado
    const alquileresFiltrados = pagosAlquiler.filter((a) => {
        if (filtroAlquiler !== 'TODOS' && String(a.estado || '').toUpperCase() !== filtroAlquiler) {
            return false;
        }
        const texto = busquedaMes.toLowerCase();
        if (!texto) return true;
        return (
            String(a.periodo || '').toLowerCase().includes(texto) ||
            String(a.concepto || '').toLowerCase().includes(texto) ||
            String(a.nombreInquilino || '').toLowerCase().includes(texto) ||
            String(a.metodoPago || '').toLowerCase().includes(texto) ||
            String(a.fechaPago || '').toLowerCase().includes(texto)
        );
    });

    const alquileresPendientesCount = pagosAlquiler.filter((a) => a.estado === 'PENDIENTE_VALIDACION').length;
    const totalAlquilerAprobado = pagosAlquiler
        .filter((a) => a.estado === 'APROBADO')
        .reduce((acc, a) => acc + (parseFloat(a.monto) || 0), 0);

    const sumaPagosMantAprobados = pagosBD
        .filter((v) => v.tipoCuentaNorm === 'MANTENIMIENTO' && v.estado === 'APROBADO')
        .reduce((acc, v) => acc + (parseFloat(v.monto) || 0), 0);
    const totalAprobadoMant = Math.max(abonadoPerfilBD, sumaPagosMantAprobados);

    const totalAprobadoServicios = pagosBD
        .filter((v) => v.tipoCuentaNorm === 'EXTRAORDINARIO' && v.estado === 'APROBADO')
        .reduce((acc, v) => acc + (parseFloat(v.monto) || 0), 0);

    const sumaPagosGasAprobados = pagosBD
        .filter((v) => v.tipoCuentaNorm === 'GAS' && v.estado === 'APROBADO')
        .reduce((acc, v) => acc + (parseFloat(v.monto) || 0), 0);
    const totalAprobadoGas = Math.max(gasPagadoTablaBD, sumaPagosGasAprobados);

    const descargarPDF = async () => {
        const esAlq = vistaActiva === 'ALQUILER';
        const lista = esAlq ? alquileresFiltrados : filtrados;

        if (lista.length === 0) {
            ResiAlert.warning('Sin Recibos para Exportar', 'No tienes pagos registrados en el filtro actual.');
            return;
        }

        const tarjetasHTML = lista
            .map((v) => {
                const uriImg = resolverUrlImagen(v.comprobanteUrl ?? v.comprobanteImg);
                const tipoLabel = esAlq
                    ? `ALQUILER • ${v.periodo || ''}`
                    : v.tipoCuentaNorm === 'EXTRAORDINARIO'
                        ? 'SERVICIO / REPARACIÓN'
                        : v.tipoCuentaNorm === 'GAS'
                            ? 'GAS GLP'
                            : 'MANTENIMIENTO';
                const moneda = esAlq ? v.moneda || monedaAlquiler : 'RD$';
                const extraPersona = esAlq && v.nombreInquilino ? `<div style="font-size:11px; margin-top:4px;">Inquilino: ${v.nombreInquilino}</div>` : '';
                return `
                <div class="voucher-item">
                  <div class="v-header">
                    <b>Recibo #${v.id} [${tipoLabel}] | Fecha: ${v.fechaPago?.split('T')[0] || 'Reciente'} | ${moneda} ${Number(v.monto).toFixed(2)}</b><br/>
                    <span style="color: ${v.estado === 'APROBADO' ? '#16A34A' : '#DC2626'}; font-weight: bold;">
                        Estado: ${String(v.estado || '').replace('_', ' ')}
                    </span>
                  </div>
                  <div class="bhd-card" style="background: ${esAlq ? '#F59E0B' : '#4ADE80'};">
                    <div class="black-tag">${v.concepto || 'Pago de Unidad'}</div>
                    <div class="bhd-inner">
                      <div style="font-size:18px; font-weight:bold;">${moneda} ${Number(v.monto).toFixed(2)}</div>
                      <div style="font-size:11px; margin-top:6px;">Método: ${v.metodoPago}</div>
                      ${extraPersona}
                      ${uriImg ? `<img src="${uriImg}" style="max-width:100%; max-height:180px; margin-top:8px; border-radius:6px;" />` : ''}
                    </div>
                  </div>
                </div>`;
            })
            .join('');

        const tituloDoc = esAlq
            ? `Historial Privado de Alquiler (Apto ${miAptoReal})`
            : `Historial de Pagos del Residencial (Apto ${miAptoReal} - ${session?.nombre || 'Residente'})`;

        const resumenLinea = esAlq
            ? `<b>Total Alquiler Aprobado:</b> ${monedaAlquiler} ${totalAlquilerAprobado.toFixed(2)} &nbsp;|&nbsp; <b>Propietario:</b> ${nombrePropietarioAlq || session?.nombre || ''} &nbsp;|&nbsp; <b>Documento privado entre Propietario e Inquilino</b>`
            : esInquilino && !inquilinoPuedeMant
                ? `<b>Servicios / Rep. Pagados:</b> RD$ ${totalAprobadoServicios.toFixed(2)} &nbsp;|&nbsp; <b>Gas GLP Pagado:</b> RD$ ${totalAprobadoGas.toFixed(2)}`
                : `<b>Mantenimiento Aprobado:</b> RD$ ${totalAprobadoMant.toFixed(2)} &nbsp;|&nbsp; <b>Servicios / Rep.:</b> RD$ ${totalAprobadoServicios.toFixed(2)} &nbsp;|&nbsp; <b>Gas GLP:</b> RD$ ${totalAprobadoGas.toFixed(2)}`;

        const construirHTML = (incluirScriptPrint: boolean) => `
          <html>
            <head>
              <meta charset="utf-8" />
              <title>${tituloDoc}</title>
              <style>
                body { font-family: Arial, sans-serif; padding: 24px; color: #0F172A; }
                .grid { display: flex; flex-wrap: wrap; gap: 16px; }
                .voucher-item { width: 46%; border: 1px solid #ccc; padding: 10px; border-radius: 8px; page-break-inside: avoid; }
                .bhd-card { padding: 10px; border-radius: 8px; margin-top: 6px; }
                .black-tag { background: #1E293B; color: #fff; padding: 6px; text-align: center; font-weight: bold; border-radius: 4px; }
                .bhd-inner { background: #fff; padding: 10px; margin-top: 6px; text-align: center; border-radius: 6px; }
              </style>
            </head>
            <body>
              <h2>${tituloDoc}</h2>
              <p>${resumenLinea}</p>
              <div class="grid">${tarjetasHTML}</div>
              ${incluirScriptPrint ? '<script>window.onload = function() { window.print(); };</script>' : ''}
            </body>
          </html>
        `;

        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            const Win = window.open('', '_blank');
            if (Win) {
                Win.document.write(construirHTML(true));
                Win.document.close();
            }
        } else {
            try {
                const { uri } = await Print.printToFileAsync({ html: construirHTML(false) });
                if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(uri, {
                        mimeType: 'application/pdf',
                        dialogTitle: tituloDoc,
                    });
                } else {
                    ResiAlert.success('PDF Generado', `Guardado en: ${uri}`);
                }
            } catch (err) {
                console.error('Error exportando PDF:', err);
                ResiAlert.error('Error', 'No se pudo generar el PDF de tus recibos en el celular.');
            }
        }
    };

    const uriVisor = resolverUrlImagen(voucherEnVisor?.comprobanteUrl ?? voucherEnVisor?.comprobanteImg);

    const opcionesFiltroResidencial =
        esInquilino && !inquilinoPuedeMant
            ? [
                { id: 'TODOS', label: `Todos (${pagosBD.length})` },
                { id: 'EXTRAORDINARIO', label: 'Servicios / Rep.' },
                { id: 'GAS', label: 'Gas GLP' },
            ]
            : [
                { id: 'TODOS', label: `Todos (${pagosBD.length})` },
                { id: 'MANTENIMIENTO', label: 'Mantenimiento' },
                { id: 'EXTRAORDINARIO', label: 'Servicios / Rep.' },
                { id: 'GAS', label: 'Gas GLP' },
            ];

    return (
        <ScrollView style={[styles.container, { backgroundColor: colors.bg }]} contentContainerStyle={styles.content}>
            {/* SELECTOR DE HISTORIAL: RESIDENCIAL VS ALQUILER PRIVADO */}
            <View style={styles.mainSwitcher}>
                <TouchableOpacity
                    style={[
                        styles.mainSwitchBtn,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        vistaActiva === 'RESIDENCIAL' && { backgroundColor: colors.primary, borderColor: colors.primary },
                    ]}
                    onPress={() => setVistaActiva('RESIDENCIAL')}
                >
                    <Feather
                        name="home"
                        size={15}
                        color={vistaActiva === 'RESIDENCIAL' ? '#FFFFFF' : colors.text}
                    />
                    <Text
                        style={[
                            styles.mainSwitchTxt,
                            { color: vistaActiva === 'RESIDENCIAL' ? '#FFFFFF' : colors.text },
                        ]}
                    >
                        Pagos del Residencial ({pagosBD.length})
                    </Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[
                        styles.mainSwitchBtn,
                        { backgroundColor: colors.card, borderColor: colors.border },
                        vistaActiva === 'ALQUILER' && { backgroundColor: '#B45309', borderColor: '#B45309' },
                    ]}
                    onPress={() => setVistaActiva('ALQUILER')}
                >
                    <Feather
                        name="key"
                        size={15}
                        color={vistaActiva === 'ALQUILER' ? '#FFFFFF' : amberAccent}
                    />
                    <Text
                        style={[
                            styles.mainSwitchTxt,
                            { color: vistaActiva === 'ALQUILER' ? '#FFFFFF' : colors.text },
                        ]}
                    >
                        Alquiler Privado ({pagosAlquiler.length})
                        {alquileresPendientesCount > 0 ? ` • ${alquileresPendientesCount} ⏳` : ''}
                    </Text>
                </TouchableOpacity>
            </View>

            {/* BANNER DE RESUMEN Y EXPORTAR PDF */}
            <View
                style={[
                    styles.headerBanner,
                    {
                        backgroundColor: vistaActiva === 'ALQUILER'
                            ? darkMode ? colors.card : '#78350F'
                            : darkMode ? colors.card : '#2D3E4E',
                        borderColor: vistaActiva === 'ALQUILER' ? amberAccent : colors.border,
                        borderWidth: darkMode ? 1 : 0,
                    },
                ]}
            >
                <View style={{ flex: 1 }}>
                    <Text style={[styles.bannerTitle, { color: darkMode ? colors.text : '#FFFFFF' }]}>
                        {vistaActiva === 'ALQUILER'
                            ? `HISTORIAL PRIVADO DE ALQUILER (Apto ${miAptoReal})`
                            : `HISTORIAL DE PAGOS REPORTADOS (Apto ${miAptoReal})`}
                    </Text>
                    <Text style={[styles.bannerMeta, { color: darkMode ? colors.subText : '#FDE68A' }]}>
                        {vistaActiva === 'ALQUILER'
                            ? `100% privado (no visible para Admin) • Total Aprobado: ${monedaAlquiler} ${totalAlquilerAprobado.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                            : esInquilino && !inquilinoPuedeMant
                                ? `Inquilino: ${session?.nombre} • Servicios / Rep.: RD$ ${totalAprobadoServicios.toLocaleString('en-US', { minimumFractionDigits: 2 })} • Gas: RD$ ${totalAprobadoGas.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                                : `Titular: ${session?.nombre} • Mant.: RD$ ${totalAprobadoMant.toLocaleString('en-US', { minimumFractionDigits: 2 })} • Servicios: RD$ ${totalAprobadoServicios.toLocaleString('en-US', { minimumFractionDigits: 2 })} • Gas: RD$ ${totalAprobadoGas.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
                    </Text>
                </View>
                <TouchableOpacity
                    style={[styles.pdfBtn, { backgroundColor: vistaActiva === 'ALQUILER' ? '#B45309' : colors.primary }]}
                    onPress={() => void descargarPDF()}
                >
                    <Feather name="download" size={18} color="#FFFFFF" />
                    <Text style={styles.pdfBtnText}>
                        Descargar PDF ({vistaActiva === 'ALQUILER' ? alquileresFiltrados.length : filtrados.length})
                    </Text>
                </TouchableOpacity>
            </View>

            {/* BUSCADOR */}
            <View style={styles.inputsGrid}>
                <View style={styles.inputCol}>
                    <Text style={[styles.label, { color: colors.text }]}>
                        {vistaActiva === 'ALQUILER'
                            ? 'Buscar pago de alquiler por Mes, Inquilino, Método o Fecha'
                            : 'Buscar pago por Concepto, Tipo, Método o Fecha'}
                    </Text>
                    <View
                        style={[
                            styles.searchBarContainer,
                            { backgroundColor: colors.card, borderColor: colors.border },
                        ]}
                    >
                        <Feather name="search" size={16} color={colors.subText} />
                        <TextInput
                            style={[styles.searchInputDirect, { color: colors.text }]}
                            placeholder={
                                vistaActiva === 'ALQUILER'
                                    ? 'Ej: Diciembre, Carlos, Transferencia, 2026...'
                                    : 'Ej: Motor, Octubre, Gas, Transferencia, 2026...'
                            }
                            value={busquedaMes}
                            onChangeText={setBusquedaMes}
                            placeholderTextColor={colors.subText}
                        />
                        {busquedaMes ? (
                            <TouchableOpacity onPress={() => setBusquedaMes('')}>
                                <Feather name="x-circle" size={18} color={colors.subText} />
                            </TouchableOpacity>
                        ) : null}
                    </View>
                </View>
            </View>

            {/* SUB-FILTROS */}
            {vistaActiva === 'RESIDENCIAL' ? (
                <View style={styles.filterRow}>
                    {opcionesFiltroResidencial.map((f) => (
                        <TouchableOpacity
                            key={f.id}
                            style={[
                                styles.filterPill,
                                { backgroundColor: colors.card, borderColor: colors.border },
                                filtro === f.id && {
                                    backgroundColor: f.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                    borderColor: f.id === 'EXTRAORDINARIO' ? '#0F766E' : colors.primary,
                                },
                            ]}
                            onPress={() => setFiltro(f.id as any)}
                        >
                            <Text
                                style={[
                                    styles.filterPillText,
                                    { color: colors.text },
                                    filtro === f.id && { color: '#FFFFFF' },
                                ]}
                            >
                                {f.label}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            ) : (
                <View style={styles.filterRow}>
                    {([
                        { id: 'TODOS', label: `Todos (${pagosAlquiler.length})` },
                        { id: 'PENDIENTE_VALIDACION', label: `Por Validar (${alquileresPendientesCount})` },
                        { id: 'APROBADO', label: 'Aprobados' },
                        { id: 'RECHAZADO', label: 'Rechazados' },
                    ] as const).map((f) => (
                        <TouchableOpacity
                            key={f.id}
                            style={[
                                styles.filterPill,
                                { backgroundColor: colors.card, borderColor: colors.border },
                                filtroAlquiler === f.id && {
                                    backgroundColor: '#B45309',
                                    borderColor: '#B45309',
                                },
                            ]}
                            onPress={() => setFiltroAlquiler(f.id)}
                        >
                            <Text
                                style={[
                                    styles.filterPillText,
                                    { color: colors.text },
                                    filtroAlquiler === f.id && { color: '#FFFFFF' },
                                ]}
                            >
                                {f.label}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            )}

            {/* LISTADO */}
            {cargando ? (
                <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 20 }} />
            ) : vistaActiva === 'ALQUILER' ? (
                <View style={styles.vouchersGrid}>
                    {alquileresFiltrados.length === 0 ? (
                        <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Feather name="key" size={28} color={amberAccent} />
                            <Text style={{ color: colors.subText, fontWeight: '600', marginTop: 8, textAlign: 'center' }}>
                                No hay recibos de alquiler en este filtro para el Apto {miAptoReal}.
                            </Text>
                        </View>
                    ) : null}

                    {alquileresFiltrados.map((a) => {
                        const uriImg = resolverUrlImagen(a.comprobanteUrl);
                        const esPendiente = a.estado === 'PENDIENTE_VALIDACION';
                        const esAprobado = a.estado === 'APROBADO';

                        return (
                            <View
                                key={a.id}
                                style={[
                                    styles.voucherWrapper,
                                    { backgroundColor: colors.card, borderColor: colors.border },
                                ]}
                            >
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                    <View style={[styles.accountTag, { backgroundColor: '#B4530920' }]}>
                                        <Text style={[styles.accountTagText, { color: amberAccent }]}>
                                            🔑 ALQUILER • {String(a.periodo || '').toUpperCase()}
                                        </Text>
                                    </View>
                                    <Text
                                        style={[
                                            styles.vApproved,
                                            { color: colors.success },
                                            esPendiente && { color: colors.warning },
                                            a.estado === 'RECHAZADO' && { color: colors.danger },
                                        ]}
                                    >
                                        {String(a.estado || '').replace('_', ' ')}
                                    </Text>
                                </View>

                                <Text style={[styles.vMeta, { color: colors.subText, marginBottom: 2 }]}>
                                    Recibo #{a.id} • {a.fechaPago?.split('T')[0]} • {a.nombreInquilino || 'Inquilino'}
                                </Text>
                                <Text style={[styles.vMeta, { color: colors.text, marginBottom: 8 }]}>
                                    Monto: {a.moneda || monedaAlquiler} {Number(a.monto).toLocaleString('en-US', { minimumFractionDigits: 2 })} • {a.metodoPago}
                                </Text>

                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={() => uriImg && setVoucherEnVisor(a)}
                                    style={[
                                        styles.bhdOuter,
                                        { backgroundColor: darkMode ? '#78350F' : '#F59E0B' },
                                        a.estado === 'RECHAZADO' && {
                                            backgroundColor: darkMode ? colors.dangerBg : '#FCA5A5',
                                        },
                                        esAprobado && {
                                            backgroundColor: darkMode ? '#166534' : '#4ADE80',
                                        },
                                    ]}
                                >
                                    <View style={styles.blackOverlayTag}>
                                        <Text style={styles.blackOverlayText}>{a.concepto}</Text>
                                    </View>
                                    {uriImg ? (
                                        <View style={[styles.bhdWhiteBox, { backgroundColor: colors.bg }]}>
                                            <Image
                                                source={{ uri: uriImg }}
                                                style={{ width: '100%', height: 150 }}
                                                resizeMode="contain"
                                            />
                                            <Text style={[styles.zoomHintText, { color: colors.primary }]}>
                                                🔍 Toca para ver el voucher en pantalla completa
                                            </Text>
                                        </View>
                                    ) : (
                                        <View style={[styles.bhdWhiteBox, { backgroundColor: colors.bg }]}>
                                            <Feather name="check-circle" size={34} color={esAprobado ? colors.success : amberAccent} />
                                            <Text style={[styles.bhdAmount, { color: colors.text }]}>
                                                {a.moneda || monedaAlquiler} {Number(a.monto).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                            </Text>
                                            <Text style={[styles.bhdLine, { color: colors.subText }]}>
                                                Método: {a.metodoPago} • Sin imagen adjunta
                                            </Text>
                                        </View>
                                    )}
                                </TouchableOpacity>

                                {a.notaPropietario ? (
                                    <View style={{ marginTop: 8, padding: 8, borderRadius: 8, backgroundColor: colors.inputBg }}>
                                        <Text style={{ fontSize: 11, color: colors.text }}>
                                            <Text style={{ fontWeight: '800' }}>Nota del propietario: </Text>
                                            {a.notaPropietario}
                                        </Text>
                                    </View>
                                ) : null}

                                {!esInquilino ? (
                                    <View style={[styles.cardActionsRow, { borderTopColor: colors.inputBg }]}>
                                        {esPendiente && (
                                            <>
                                                <TouchableOpacity
                                                    style={[styles.editBtn, { backgroundColor: colors.success, borderColor: colors.success }]}
                                                    disabled={procesandoAlq}
                                                    onPress={() => void actualizarEstadoAlquilerPropietario(a, 'APROBADO')}
                                                >
                                                    <Feather name="check" size={14} color="#FFFFFF" />
                                                    <Text style={[styles.editBtnText, { color: '#FFFFFF' }]}>Aprobar</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.deleteBtn, { backgroundColor: colors.danger, borderColor: colors.danger }]}
                                                    disabled={procesandoAlq}
                                                    onPress={() => {
                                                        setModalRechazoAlq(a);
                                                        setMotivoRechazoAlq('');
                                                    }}
                                                >
                                                    <Feather name="x" size={14} color="#FFFFFF" />
                                                    <Text style={[styles.deleteBtnText, { color: '#FFFFFF' }]}>Rechazar</Text>
                                                </TouchableOpacity>
                                            </>
                                        )}
                                        <TouchableOpacity
                                            style={[
                                                styles.deleteBtn,
                                                {
                                                    flex: esPendiente ? 0.5 : 1,
                                                    backgroundColor: colors.dangerBg,
                                                    borderColor: colors.dangerBg,
                                                },
                                            ]}
                                            onPress={() => eliminarMiPago(a, true)}
                                        >
                                            <Feather name="trash-2" size={14} color={colors.danger} />
                                            {!esPendiente && (
                                                <Text style={[styles.deleteBtnText, { color: colors.danger }]}>Eliminar</Text>
                                            )}
                                        </TouchableOpacity>
                                    </View>
                                ) : !esAprobado ? (
                                    <View style={[styles.cardActionsRow, { borderTopColor: colors.inputBg }]}>
                                        <TouchableOpacity
                                            style={[styles.editBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }]}
                                            onPress={() => abrirModalEditar(a, true)}
                                        >
                                            <Feather name="edit-2" size={14} color={colors.primary} />
                                            <Text style={[styles.editBtnText, { color: colors.primary }]}>Modificar</Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[styles.deleteBtn, { backgroundColor: colors.dangerBg, borderColor: colors.dangerBg }]}
                                            onPress={() => eliminarMiPago(a, true)}
                                        >
                                            <Feather name="trash-2" size={14} color={colors.danger} />
                                            <Text style={[styles.deleteBtnText, { color: colors.danger }]}>Eliminar</Text>
                                        </TouchableOpacity>
                                    </View>
                                ) : (
                                    <View style={[styles.certifiedRow, { borderTopColor: colors.inputBg }]}>
                                        <Feather name="lock" size={13} color={colors.success} />
                                        <Text style={[styles.certifiedText, { color: colors.success }]}>
                                            Recibo de alquiler aprobado por el propietario
                                        </Text>
                                    </View>
                                )}
                            </View>
                        );
                    })}
                </View>
            ) : (
                <View style={styles.vouchersGrid}>
                    {filtrados.length === 0 ? (
                        <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                            <Feather name="inbox" size={28} color={colors.subText} />
                            <Text style={{ color: colors.subText, fontWeight: '600', marginTop: 8 }}>
                                No hay recibos individuales reportados en este filtro para el Apto {miAptoReal}.
                            </Text>
                        </View>
                    ) : null}

                    {filtrados.map((v) => {
                        const uriImg = resolverUrlImagen(v.comprobanteUrl ?? v.comprobanteImg);
                        const puedeModificar = String(v.estado || '').toUpperCase() !== 'APROBADO';
                        const tipo = v.tipoCuentaNorm || resolverTipoCuenta(v);
                        const esExtra = tipo === 'EXTRAORDINARIO';
                        const esGas = tipo === 'GAS';

                        return (
                            <View
                                key={v.id}
                                style={[
                                    styles.voucherWrapper,
                                    { backgroundColor: colors.card, borderColor: colors.border },
                                ]}
                            >
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                    <View
                                        style={[
                                            styles.accountTag,
                                            esExtra
                                                ? { backgroundColor: '#0F766E20' }
                                                : esGas
                                                    ? { backgroundColor: colors.warningBg }
                                                    : { backgroundColor: colors.primarySoft },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.accountTagText,
                                                esExtra
                                                    ? { color: '#0F766E' }
                                                    : esGas
                                                        ? { color: colors.warning }
                                                        : { color: colors.primary },
                                            ]}
                                        >
                                            {esExtra ? '🔧 SERVICIO / REPARACIÓN' : esGas ? '🔥 GAS GLP' : '🏢 MANTENIMIENTO'}
                                        </Text>
                                    </View>
                                    <Text
                                        style={[
                                            styles.vApproved,
                                            { color: colors.success },
                                            v.estado === 'PENDIENTE_VALIDACION' && { color: colors.warning },
                                            v.estado === 'RECHAZADO' && { color: colors.danger },
                                        ]}
                                    >
                                        {String(v.estado || '').replace('_', ' ')}
                                    </Text>
                                </View>

                                <Text style={[styles.vMeta, { color: colors.subText, marginBottom: 2 }]}>
                                    Recibo #{v.id} • {v.fechaPago?.split('T')[0]}
                                </Text>
                                <Text style={[styles.vMeta, { color: colors.text, marginBottom: 8 }]}>
                                    Monto: RD$ {Number(v.monto).toLocaleString('en-US', { minimumFractionDigits: 2 })} •{' '}
                                    {v.metodoPago}
                                </Text>

                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={() => uriImg && setVoucherEnVisor(v)}
                                    style={[
                                        styles.bhdOuter,
                                        { backgroundColor: esExtra ? '#0F766E' : darkMode ? '#166534' : '#4ADE80' },
                                        v.estado === 'RECHAZADO' && {
                                            backgroundColor: darkMode ? colors.dangerBg : '#FCA5A5',
                                        },
                                        v.estado === 'PENDIENTE_VALIDACION' && {
                                            backgroundColor: darkMode ? colors.warningBg : '#FCD34D',
                                        },
                                    ]}
                                >
                                    <View style={styles.blackOverlayTag}>
                                        <Text style={styles.blackOverlayText}>{v.concepto}</Text>
                                    </View>
                                    {uriImg ? (
                                        <View style={[styles.bhdWhiteBox, { backgroundColor: colors.bg }]}>
                                            <Image
                                                source={{ uri: uriImg }}
                                                style={{ width: '100%', height: 150 }}
                                                resizeMode="contain"
                                            />
                                            <Text style={[styles.zoomHintText, { color: colors.primary }]}>
                                                🔍 Toca para ver el voucher en pantalla completa
                                            </Text>
                                        </View>
                                    ) : (
                                        <View style={[styles.bhdWhiteBox, { backgroundColor: colors.bg }]}>
                                            <Feather name="check-circle" size={36} color={colors.success} />
                                            <Text style={[styles.bhdAmount, { color: colors.text }]}>
                                                RD${' '}
                                                {Number(v.monto).toLocaleString('en-US', {
                                                    minimumFractionDigits: 2,
                                                })}
                                            </Text>
                                            <Text style={[styles.bhdLine, { color: colors.subText }]}>
                                                Método: {v.metodoPago}
                                            </Text>
                                            <Text style={[styles.bhdLine, { color: colors.subText }]}>
                                                Sin imagen adjunta
                                            </Text>
                                        </View>
                                    )}
                                </TouchableOpacity>

                                {puedeModificar ? (
                                    <View style={[styles.cardActionsRow, { borderTopColor: colors.inputBg }]}>
                                        <TouchableOpacity
                                            style={[
                                                styles.editBtn,
                                                {
                                                    backgroundColor: colors.primarySoft,
                                                    borderColor: colors.primarySoft,
                                                },
                                            ]}
                                            onPress={() => abrirModalEditar(v, false)}
                                        >
                                            <Feather name="edit-2" size={14} color={colors.primary} />
                                            <Text style={[styles.editBtnText, { color: colors.primary }]}>
                                                Modificar
                                            </Text>
                                        </TouchableOpacity>
                                        <TouchableOpacity
                                            style={[
                                                styles.deleteBtn,
                                                {
                                                    backgroundColor: colors.dangerBg,
                                                    borderColor: colors.dangerBg,
                                                },
                                            ]}
                                            onPress={() => eliminarMiPago(v, false)}
                                        >
                                            <Feather name="trash-2" size={14} color={colors.danger} />
                                            <Text style={[styles.deleteBtnText, { color: colors.danger }]}>
                                                Eliminar
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                ) : (
                                    <View style={[styles.certifiedRow, { borderTopColor: colors.inputBg }]}>
                                        <Feather name="lock" size={13} color={colors.success} />
                                        <Text style={[styles.certifiedText, { color: colors.success }]}>
                                            {esExtra
                                                ? 'Recibo aprobado y aplicado a este servicio'
                                                : 'Recibo aprobado y acreditado a tu balance'}
                                        </Text>
                                    </View>
                                )}
                            </View>
                        );
                    })}
                </View>
            )}

            {/* MODAL RECHAZAR ALQUILER CON MOTIVO (PROPIETARIO) */}
            <Modal
                visible={modalRechazoAlq !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setModalRechazoAlq(null)}
            >
                <View
                    style={[
                        styles.modalBackdrop,
                        { backgroundColor: darkMode ? 'rgba(0,0,0,0.8)' : 'rgba(15, 23, 42, 0.6)' },
                    ]}
                >
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }]}>
                        <View style={styles.modalHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.modalTitle, { color: colors.text }]}>
                                    Rechazar Alquiler ({modalRechazoAlq?.periodo})
                                </Text>
                                <Text style={[styles.modalSub, { color: colors.subText }]}>
                                    Indica opcionalmente el motivo para que tu inquilino pueda corregirlo.
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setModalRechazoAlq(null)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        <Text style={[styles.label, { color: colors.text }]}>Motivo / Nota (Opcional)</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={motivoRechazoAlq}
                            onChangeText={setMotivoRechazoAlq}
                            placeholder="Ej: La imagen está borrosa o el monto no coincide"
                            placeholderTextColor={colors.subText}
                        />

                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                            <TouchableOpacity
                                style={[styles.cancelModalBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setModalRechazoAlq(null)}
                            >
                                <Text style={[styles.cancelModalText, { color: colors.subText }]}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.submitModalBtn, { backgroundColor: colors.danger }, procesandoAlq && { opacity: 0.7 }]}
                                disabled={procesandoAlq}
                                onPress={() =>
                                    modalRechazoAlq &&
                                    void actualizarEstadoAlquilerPropietario(
                                        modalRechazoAlq,
                                        'RECHAZADO',
                                        motivoRechazoAlq.trim()
                                    )
                                }
                            >
                                <Text style={styles.submitModalText}>
                                    {procesandoAlq ? 'Rechazando...' : 'Confirmar Rechazo'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* MODAL PARA MODIFICAR PAGO PENDIENTE / RECHAZADO */}
            <Modal
                visible={modalEditarVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setModalEditarVisible(false)}
            >
                <View
                    style={[
                        styles.modalBackdrop,
                        { backgroundColor: darkMode ? 'rgba(0,0,0,0.8)' : 'rgba(15, 23, 42, 0.6)' },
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
                                    Modificar {editandoEsAlquiler ? 'Alquiler' : 'Pago'} #{pagoEditando?.id}
                                </Text>
                                <Text style={[styles.modalSub, { color: colors.subText }]}>
                                    Al guardar los cambios, el comprobante se enviará nuevamente a validación.
                                </Text>
                            </View>
                            <TouchableOpacity onPress={() => setModalEditarVisible(false)}>
                                <Feather name="x" size={22} color={colors.subText} />
                            </TouchableOpacity>
                        </View>

                        {editandoEsAlquiler && (
                            <>
                                <Text style={[styles.label, { color: colors.text }]}>Mes / Período</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={editPeriodo}
                                    onChangeText={setEditPeriodo}
                                    placeholderTextColor={colors.subText}
                                />
                            </>
                        )}

                        <Text style={[styles.label, { color: colors.text }]}>Método de Pago</Text>
                        <View style={styles.pillGroup}>
                            {(['TRANSFERENCIA', 'EFECTIVO'] as const).map((m) => (
                                <TouchableOpacity
                                    key={m}
                                    style={[
                                        styles.choicePill,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                        editMetodo === m && {
                                            backgroundColor: colors.primary,
                                            borderColor: colors.primary,
                                        },
                                    ]}
                                    onPress={() => setEditMetodo(m)}
                                >
                                    <Text
                                        style={[
                                            styles.choicePillText,
                                            { color: colors.text },
                                            editMetodo === m && { color: '#FFFFFF' },
                                        ]}
                                    >
                                        {m}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <Text style={[styles.label, { color: colors.text }]}>
                            Monto Pagado ({editandoEsAlquiler ? pagoEditando?.moneda || monedaAlquiler : 'RD$'})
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
                            keyboardType="numeric"
                            value={editMonto}
                            onChangeText={setEditMonto}
                            placeholder="0.00"
                            placeholderTextColor={colors.subText}
                        />

                        <Text style={[styles.label, { color: colors.text }]}>Concepto / Detalle</Text>
                        <TextInput
                            style={[
                                styles.input,
                                {
                                    backgroundColor: colors.inputBg,
                                    borderColor: colors.border,
                                    color: colors.text,
                                },
                            ]}
                            value={editConcepto}
                            onChangeText={setEditConcepto}
                            placeholderTextColor={colors.subText}
                        />

                        <TouchableOpacity
                            style={[
                                styles.uploadBox,
                                { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                            ]}
                            onPress={() => void seleccionarImagenEdicion()}
                        >
                            <Feather name="image" size={18} color={colors.primary} />
                            <Text style={[styles.uploadTitle, { color: colors.primary }]}>
                                {editVoucherUri
                                    ? 'Cambiar Imagen del Comprobante'
                                    : 'Adjuntar Imagen del Voucher'}
                            </Text>
                        </TouchableOpacity>

                        {editVoucherUri && (
                            <View
                                style={[
                                    styles.previewImageContainer,
                                    { backgroundColor: colors.inputBg, borderColor: colors.border },
                                ]}
                            >
                                <Image
                                    source={{ uri: editVoucherUri }}
                                    style={styles.previewImage}
                                    resizeMode="contain"
                                />
                                <TouchableOpacity
                                    style={[styles.removeImageXBtn, { backgroundColor: colors.danger }]}
                                    onPress={() => setEditVoucherUri(null)}
                                >
                                    <Feather name="x" size={14} color="#FFFFFF" />
                                </TouchableOpacity>
                            </View>
                        )}

                        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                            <TouchableOpacity
                                style={[styles.cancelModalBtn, { backgroundColor: colors.inputBg }]}
                                onPress={() => setModalEditarVisible(false)}
                            >
                                <Text style={[styles.cancelModalText, { color: colors.subText }]}>
                                    Cancelar
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.submitModalBtn,
                                    { backgroundColor: colors.primary },
                                    guardandoEdicion && { opacity: 0.7 },
                                ]}
                                disabled={guardandoEdicion}
                                onPress={() => void guardarEdicionPago()}
                            >
                                <Feather name="check-circle" size={16} color="#FFFFFF" />
                                <Text style={styles.submitModalText}>
                                    {guardandoEdicion ? 'Guardando...' : 'Actualizar y Enviar'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>

            {/* VISOR DE VOUCHER */}
            <Modal
                visible={voucherEnVisor !== null}
                transparent
                animationType="fade"
                onRequestClose={() => setVoucherEnVisor(null)}
            >
                <View style={styles.lightboxBackdrop}>
                    <View style={styles.lightboxHeader}>
                        <View style={{ flex: 1, paddingRight: 10 }}>
                            <Text style={styles.lightboxTitle}>{voucherEnVisor?.concepto}</Text>
                            <Text style={styles.lightboxSub}>
                                {voucherEnVisor?.moneda || 'RD$'}{' '}
                                {Number(voucherEnVisor?.monto || 0).toLocaleString()} •{' '}
                                {voucherEnVisor?.metodoPago}
                            </Text>
                        </View>
                        <TouchableOpacity style={styles.lightboxClose} onPress={() => setVoucherEnVisor(null)}>
                            <Feather name="x" size={22} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>
                    {uriVisor ? (
                        <Image
                            source={{ uri: uriVisor }}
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
    content: { padding: 24, paddingBottom: 48, gap: 18 },
    mainSwitcher: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    mainSwitchBtn: { flex: 1, minWidth: 160, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1 },
    mainSwitchTxt: { fontSize: 12.5, fontWeight: '800' },
    headerBanner: { borderRadius: 16, padding: 22, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
    bannerTitle: { fontSize: 18, fontWeight: '800' },
    bannerMeta: { fontSize: 13, marginTop: 4, fontWeight: '600' },
    pdfBtn: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
    pdfBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    inputsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
    inputCol: { flex: 1, minWidth: 260 },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
    searchBarContainer: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, height: 42, paddingHorizontal: 12, gap: 8 },
    searchInputDirect: { flex: 1, height: '100%', fontSize: 14, paddingVertical: 0, outlineStyle: 'none' } as any,
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    filterPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
    filterPillText: { fontSize: 12, fontWeight: '700' },
    emptyCard: { width: '100%', borderRadius: 16, padding: 32, alignItems: 'center', borderWidth: 1 },
    vouchersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
    voucherWrapper: { width: 340, borderRadius: 14, padding: 14, borderWidth: 1 },
    accountTag: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
    accountTagText: { fontSize: 10, fontWeight: '800' },
    vMeta: { fontSize: 12, fontWeight: '800' },
    vApproved: { fontSize: 11, fontWeight: '800' },
    bhdOuter: { borderRadius: 12, padding: 12 },
    blackOverlayTag: { backgroundColor: '#1E293B', padding: 8, borderRadius: 6, marginBottom: 8 },
    blackOverlayText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', textAlign: 'center' },
    bhdWhiteBox: { borderRadius: 8, padding: 12, alignItems: 'center', gap: 4 },
    bhdAmount: { fontSize: 18, fontWeight: '800', marginVertical: 4 },
    bhdLine: { fontSize: 11 },
    zoomHintText: { fontSize: 10, fontWeight: '700', marginTop: 6 },
    cardActionsRow: { flexDirection: 'row', gap: 10, marginTop: 12, paddingTop: 10, borderTopWidth: 1 },
    editBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 8, borderWidth: 1 },
    editBtnText: { fontSize: 12, fontWeight: '800' },
    deleteBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 8, borderWidth: 1 },
    deleteBtnText: { fontSize: 12, fontWeight: '800' },
    certifiedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingTop: 10, borderTopWidth: 1 },
    certifiedText: { fontSize: 11, fontWeight: '700' },
    modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalCard: { width: '100%', maxWidth: 480, borderRadius: 20, padding: 24 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
    modalTitle: { fontSize: 18, fontWeight: '800' },
    modalSub: { fontSize: 12, marginTop: 2 },
    pillGroup: { flexDirection: 'row', gap: 8, marginBottom: 14 },
    choicePill: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
    choicePillText: { fontSize: 12, fontWeight: '800' },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 42, fontSize: 13, marginBottom: 12, outlineStyle: 'none' } as any,
    uploadBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 12, marginBottom: 12 },
    uploadTitle: { fontSize: 13, fontWeight: '700' },
    previewImageContainer: { position: 'relative', width: '100%', height: 130, borderRadius: 10, borderWidth: 1, marginBottom: 12, overflow: 'hidden' },
    previewImage: { width: '100%', height: '100%' },
    removeImageXBtn: { position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4 },
    cancelModalBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    cancelModalText: { fontSize: 13, fontWeight: '700' },
    submitModalBtn: { flex: 1.6, paddingVertical: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    submitModalText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    lightboxBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.92)', padding: 24, justifyContent: 'space-between' },
    lightboxHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    lightboxTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
    lightboxSub: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
    lightboxClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
});