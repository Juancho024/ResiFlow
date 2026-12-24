import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    TextInput,
    StyleSheet,
    Modal,
    Image,
    ActivityIndicator,
    Platform,
    Switch,
    Linking,
    KeyboardAvoidingView,
    RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SessionStore, ResiAlert, UserSession } from '../(auth)/login';
import { useAppTheme } from '../../hooks/useAppTheme';
import { exportarHtmlAPdf, ModoExportacionPdf, sanitizarNombrePdf } from '../../utils/pdfSaver';

const MEDIA_BASE = 'https://www.jrtechnology.duckdns.org';
const API_BASE = `${MEDIA_BASE}/systemmanager/api`;

interface PaqueteItem {
    id: number;
    apto: string;
    courier: string;
    descripcion?: string;
    fotoUrl?: string | null;
    pinRetiro?: string | null;
    recibidoPor?: string;
    retiradoPor?: string;
    estado: 'EN_RECEPCION' | 'ENTREGADO';
    fechaRecepcion: string;
    fechaEntrega?: string;
}

interface OpcionConteo {
    opcion: string;
    votos: number;
    porcentaje: number;
}

interface VotoNominal {
    id: number;
    apto: string;
    nombreVotante?: string;
    opcionElegida: string;
    fechaVoto: string;
}

interface VotacionItem {
    id: number;
    titulo: string;
    descripcion?: string;
    soloAlDia: boolean;
    estado: 'ACTIVA' | 'CERRADA';
    fechaCierre?: string;
    creadoPor?: string;
    fechaCreacion?: string;
    totalVotos: number;
    totalUnidades: number;
    yaVoto: boolean;
    miVoto?: string | null;
    resultados: OpcionConteo[];
    detalleVotos: VotoNominal[];
}

interface DocumentoItem {
    id: number;
    titulo: string;
    descripcion?: string;
    categoria: string;
    archivoUrl: string;
    tipoArchivo: string;
    subidoPor?: string;
    fechaSubida?: string;
}

interface EmergenciaItem {
    id: number;
    nombre: string;
    rolServicio: string;
    telefono: string;
    whatsapp?: string;
    horario?: string;
    prioridad: number;
}

interface VigilanteItem {
    id: number;
    nombre: string;
    username: string;
    telefono?: string;
    estado?: string;
}

interface VisitaItem {
    id: number;
    apto: string;
    nombreVisitante: string;
    placaVehiculo?: string;
    estado: string;
    fechaEntrada: string;
    fechaSalida?: string;
}

const COURIERS = ['Amazon', 'Shein', 'EPS', 'BM Cargo', 'Supermercado', 'PedidosYa', 'Otro'];
const CATEGORIAS_DOC = ['REGLAMENTO', 'ACTA', 'SEGURO', 'OTRO'] as const;

const resolverUrlArchivo = (ruta: string | null | undefined): string | null => {
    if (!ruta || !ruta.trim()) return null;
    const limpia = ruta.trim();
    if (limpia.startsWith('http://') || limpia.startsWith('https://') || limpia.startsWith('data:')) {
        return limpia;
    }
    if (limpia.startsWith('/')) return `${MEDIA_BASE}${limpia}`;
    return `${MEDIA_BASE}/${limpia}`;
};

const extraerBase64 = (uri: string | null): string | null => {
    if (!uri) return null;
    const partes = uri.split(',');
    return partes.length > 1 ? partes[1] : uri;
};

const formatearFecha = (iso?: string) => {
    if (!iso) return '';
    return String(iso).replace('T', ' ').substring(0, 16);
};

const escapeHtml = (valor: any): string =>
    String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

export type ComunidadSubTab = 'PAQUETES' | 'VOTACIONES' | 'DOCUMENTOS' | 'EMERGENCIAS' | 'PORTERIA';

interface ComunidadModuleProps {
    tabControlado?: ComunidadSubTab;
    ocultarCabecera?: boolean;
}

const fetchConTimeout = async (url: string, headers: Record<string, string>, ms = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        return await fetch(url, { headers, signal: controller.signal });
    } catch (err) {
        console.warn(`Fallo/Timeout en ${url}:`, err);
        return null;
    } finally {
        clearTimeout(timer);
    }
};

export function ComunidadModule({ tabControlado, ocultarCabecera = false }: ComunidadModuleProps = {}) {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const { colors } = useAppTheme();

    const [session] = useState<UserSession | null>(() => SessionStore.getSession());
    const idResidencial = session?.idResidencial || 1;
    const esAdmin = session?.rol === 'ADMIN';
    const esInquilino = session?.rol === 'INQUILINO';

    const [tab, setTab] = useState<ComunidadSubTab>(tabControlado || 'PAQUETES');
    const [cargando, setCargando] = useState(true);
    const [refrescando, setRefrescando] = useState(false);

    // Datos cargados
    const [paquetes, setPaquetes] = useState<PaqueteItem[]>([]);
    const [votaciones, setVotaciones] = useState<VotacionItem[]>([]);
    const [documentos, setDocumentos] = useState<DocumentoItem[]>([]);
    const [emergencias, setEmergencias] = useState<EmergenciaItem[]>([]);
    const [vigilantes, setVigilantes] = useState<VigilanteItem[]>([]);
    const [visitas, setVisitas] = useState<VisitaItem[]>([]);

    // Filtros / UI auxiliares
    const [filtroCatDoc, setFiltroCatDoc] = useState<string>('TODOS');
    const [votacionExpandidaId, setVotacionExpandidaId] = useState<number | null>(null);
    const [visorImagenUrl, setVisorImagenUrl] = useState<string | null>(null);
    const [votandoId, setVotandoId] = useState<number | null>(null);

    // Modal Exportar Acta PDF (nombre personalizado + guardado en carpeta Android)
    const [actaExportando, setActaExportando] = useState<VotacionItem | null>(null);
    const [actaNombreArchivo, setActaNombreArchivo] = useState('');
    const [actaIncluirNominal, setActaIncluirNominal] = useState(true);
    const [generandoActaPdf, setGenerandoActaPdf] = useState(false);

    // Modal Nuevo Paquete (Admin)
    const [modalPaqVisible, setModalPaqVisible] = useState(false);
    const [paqApto, setPaqApto] = useState('');
    const [paqCourier, setPaqCourier] = useState('Amazon');
    const [paqDesc, setPaqDesc] = useState('');
    const [paqFotoUri, setPaqFotoUri] = useState<string | null>(null);
    const [guardandoPaq, setGuardandoPaq] = useState(false);

    // Modal Entregar Paquete (Admin)
    const [paqEntregando, setPaqEntregando] = useState<PaqueteItem | null>(null);
    const [pinEntrega, setPinEntrega] = useState('');
    const [retiradoPor, setRetiradoPor] = useState('');
    const [sinPinEntrega, setSinPinEntrega] = useState(false);
    const [entregandoPaq, setEntregandoPaq] = useState(false);

    // Modal Nueva Votación (Admin)
    const [modalVotVisible, setModalVotVisible] = useState(false);
    const [votTitulo, setVotTitulo] = useState('');
    const [votDesc, setVotDesc] = useState('');
    const [votOpciones, setVotOpciones] = useState<string[]>(['A favor', 'En contra', 'Abstención']);
    const [votSoloAlDia, setVotSoloAlDia] = useState(false);
    const [votFechaCierre, setVotFechaCierre] = useState('');
    const [guardandoVot, setGuardandoVot] = useState(false);

    // Modal Subir Documento (Admin)
    const [modalDocVisible, setModalDocVisible] = useState(false);
    const [docTitulo, setDocTitulo] = useState('');
    const [docDesc, setDocDesc] = useState('');
    const [docCategoria, setDocCategoria] = useState<string>('REGLAMENTO');
    const [docTipoArchivo, setDocTipoArchivo] = useState<'PDF' | 'IMG'>('PDF');
    const [docNombreArchivo, setDocNombreArchivo] = useState('');
    const [docBase64, setDocBase64] = useState<string | null>(null);
    const [guardandoDoc, setGuardandoDoc] = useState(false);

    // Modal Contacto Emergencia (Admin)
    const [modalEmergVisible, setModalEmergVisible] = useState(false);
    const [emergEditando, setEmergEditando] = useState<EmergenciaItem | null>(null);
    const [emergNombre, setEmergNombre] = useState('');
    const [emergRol, setEmergRol] = useState('');
    const [emergTel, setEmergTel] = useState('');
    const [emergWa, setEmergWa] = useState('');
    const [emergHorario, setEmergHorario] = useState('24/7');
    const [guardandoEmerg, setGuardandoEmerg] = useState(false);

    // Modal Vigilante SEGURIDAD (Admin)
    const [modalVigVisible, setModalVigVisible] = useState(false);
    const [vigEditando, setVigEditando] = useState<VigilanteItem | null>(null);
    const [vigNombre, setVigNombre] = useState('');
    const [vigUser, setVigUser] = useState('');
    const [vigTel, setVigTel] = useState('');
    const [vigPass, setVigPass] = useState('');
    const [guardandoVig, setGuardandoVig] = useState(false);

    useEffect(() => {
        if (tabControlado) {
            setTab(tabControlado);
        }
    }, [tabControlado]);

    useEffect(() => {
        void cargarTodo(true);
    }, []);

    const cargarTodo = async (inicial = false) => {
        if (inicial) setCargando(true);
        const headers = SessionStore.getAuthHeaders();

        try {
            const urlPaquetes = esAdmin
                ? `${API_BASE}/paquetes?idResidencial=${idResidencial}`
                : `${API_BASE}/paquetes/mis-paquetes`;

            const [resPaq, resVot, resDoc, resEmerg, resUsers, resVis] = await Promise.all([
                fetchConTimeout(urlPaquetes, headers),
                fetchConTimeout(`${API_BASE}/votaciones?idResidencial=${idResidencial}`, headers),
                fetchConTimeout(`${API_BASE}/documentos?idResidencial=${idResidencial}`, headers),
                fetchConTimeout(`${API_BASE}/emergencias?idResidencial=${idResidencial}`, headers),
                esAdmin
                    ? fetchConTimeout(`${API_BASE}/usuarios?idResidencial=${idResidencial}`, headers)
                    : Promise.resolve(null),
                esAdmin
                    ? fetchConTimeout(`${API_BASE}/visitas?idResidencial=${idResidencial}`, headers)
                    : Promise.resolve(null),
            ]);

            if (
                (resPaq && SessionStore.handleUnauthorized(resPaq.status, router)) ||
                (resVot && SessionStore.handleUnauthorized(resVot.status, router)) ||
                (resDoc && SessionStore.handleUnauthorized(resDoc.status, router)) ||
                (resEmerg && SessionStore.handleUnauthorized(resEmerg.status, router)) ||
                (resUsers && SessionStore.handleUnauthorized(resUsers.status, router)) ||
                (resVis && SessionStore.handleUnauthorized(resVis.status, router))
            ) {
                return;
            }

            if (resPaq?.ok) setPaquetes(await resPaq.json());
            if (resVot?.ok) setVotaciones(await resVot.json());
            if (resDoc?.ok) setDocumentos(await resDoc.json());
            if (resEmerg?.ok) setEmergencias(await resEmerg.json());
            if (resUsers?.ok) {
                const todos = await resUsers.json();
                setVigilantes(
                    Array.isArray(todos)
                        ? todos.filter((u: any) => String(u.rol || '').toUpperCase() === 'SEGURIDAD')
                        : []
                );
            }
            if (resVis?.ok) setVisitas(await resVis.json());
        } catch (e) {
            console.log('Error cargando comunidad:', e);
        } finally {
            setCargando(false);
            setRefrescando(false);
        }
    };

    // =========================================================================
    // 1. ACCIONES PAQUETERÍA
    // =========================================================================
    const seleccionarFotoPaquete = async () => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*';
            input.onchange = (e: any) => {
                const file = e.target?.files?.[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = () => setPaqFotoUri(reader.result as string);
                    reader.readAsDataURL(file);
                }
            };
            input.click();
            return;
        }
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
            ResiAlert.warning('Permiso Requerido', 'Permite el acceso a tus fotos.');
            return;
        }
        const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.65,
            base64: true,
        });
        if (!res.canceled && res.assets?.[0]?.base64) {
            setPaqFotoUri(`data:image/jpeg;base64,${res.assets[0].base64}`);
        }
    };

    const guardarPaqueteAdmin = async () => {
        if (!paqApto.trim() || !paqCourier.trim()) {
            ResiAlert.warning('Datos Faltantes', 'Indica el apartamento y el courier.');
            return;
        }
        setGuardandoPaq(true);
        try {
            const res = await fetch(`${API_BASE}/paquetes`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    idResidencial,
                    apto: paqApto.trim().toUpperCase(),
                    courier: paqCourier.trim(),
                    descripcion: paqDesc.trim() || null,
                    fotoImgBase64: extraerBase64(paqFotoUri),
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setModalPaqVisible(false);
                setPaqApto('');
                setPaqDesc('');
                setPaqFotoUri(null);
                await cargarTodo(false);
                ResiAlert.success('Paquete Registrado', 'Se generó el PIN y se envió aviso Push al apartamento.');
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo registrar el paquete.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoPaq(false);
        }
    };

    const confirmarEntregaPaq = async () => {
        if (!paqEntregando) return;
        if (!sinPinEntrega && pinEntrega.trim().length < 4) {
            ResiAlert.warning('PIN Requerido', 'Ingresa el PIN de 4 dígitos.');
            return;
        }
        if (sinPinEntrega && !retiradoPor.trim()) {
            ResiAlert.warning('Nombre Requerido', 'Escribe quién retira el paquete.');
            return;
        }
        setEntregandoPaq(true);
        try {
            const res = await fetch(`${API_BASE}/paquetes/${paqEntregando.id}/entregar`, {
                method: 'PUT',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    pin: sinPinEntrega ? null : pinEntrega.trim(),
                    retiradoPor: retiradoPor.trim() || null,
                    sinPin: sinPinEntrega,
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setPaqEntregando(null);
                await cargarTodo(false);
                ResiAlert.toast('Paquete marcado como entregado', 'SUCCESS');
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'PIN incorrecto.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'No se pudo registrar la entrega.');
        } finally {
            setEntregandoPaq(false);
        }
    };

    const eliminarPaquete = (p: PaqueteItem) => {
        ResiAlert.confirm({
            titulo: 'Eliminar Paquete',
            mensaje: `¿Eliminar el registro de paquete #${p.id} (${p.courier} • Apto ${p.apto})?`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                const res = await fetch(`${API_BASE}/paquetes/${p.id}`, {
                    method: 'DELETE',
                    headers: SessionStore.getAuthHeaders(),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;
                if (res.ok) {
                    await cargarTodo(false);
                    ResiAlert.toast('Registro eliminado', 'INFO');
                }
            },
        });
    };

    // =========================================================================
    // 2. ACCIONES VOTACIONES DE ASAMBLEA + ACTA PDF UNIFICADA
    // =========================================================================
    const crearVotacion = async () => {
        const limpias = votOpciones.map((o) => o.trim()).filter(Boolean);
        if (!votTitulo.trim() || limpias.length < 2) {
            ResiAlert.warning('Datos Incompletos', 'Escribe el título y al menos 2 opciones de votación.');
            return;
        }
        setGuardandoVot(true);
        try {
            const res = await fetch(`${API_BASE}/votaciones`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    idResidencial,
                    titulo: votTitulo.trim(),
                    descripcion: votDesc.trim(),
                    opciones: limpias,
                    soloAlDia: votSoloAlDia,
                    fechaCierre: votFechaCierre.trim() || null,
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setModalVotVisible(false);
                setVotTitulo('');
                setVotDesc('');
                setVotOpciones(['A favor', 'En contra', 'Abstención']);
                setVotSoloAlDia(false);
                await cargarTodo(false);
                ResiAlert.success('Votación Publicada', 'Se notificó a todos los propietarios para emitir su voto.');
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo crear la votación.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'No se pudo conectar con el servidor.');
        } finally {
            setGuardandoVot(false);
        }
    };

    const emitirVoto = (v: VotacionItem, opcion: string) => {
        ResiAlert.confirm({
            titulo: 'Confirmar Voto de Asamblea',
            mensaje: `¿Confirmas el voto de tu apartamento por la opción "${opcion}"?\n\nSolo se permite 1 voto definitivo por unidad.`,
            textoConfirmar: 'Sí, Emitir Voto',
            onConfirm: async () => {
                setVotandoId(v.id);
                try {
                    const res = await fetch(`${API_BASE}/votaciones/${v.id}/votar`, {
                        method: 'POST',
                        headers: SessionStore.getAuthHeaders(true),
                        body: JSON.stringify({ opcionElegida: opcion }),
                    });
                    if (SessionStore.handleUnauthorized(res.status, router)) return;
                    const data = await res.json().catch(() => null);
                    if (res.ok) {
                        await cargarTodo(false);
                        ResiAlert.success('Voto Registrado', `Tu voto por "${opcion}" quedó certificado en el acta.`);
                    } else {
                        ResiAlert.error('No se pudo votar', data?.message || 'No cumples los requisitos o ya votaste.');
                    }
                } catch (e) {
                    ResiAlert.error('Error de Red', 'No se pudo enviar tu voto.');
                } finally {
                    setVotandoId(null);
                }
            },
        });
    };

    const cerrarVotacion = (v: VotacionItem) => {
        ResiAlert.confirm({
            titulo: 'Cerrar Votación',
            mensaje: `¿Deseas cerrar "${v.titulo}"? Ya nadie podrá votar y podrás exportar el acta final.`,
            textoConfirmar: 'Sí, Cerrar',
            peligro: true,
            onConfirm: async () => {
                const res = await fetch(`${API_BASE}/votaciones/${v.id}/cerrar`, {
                    method: 'PUT',
                    headers: SessionStore.getAuthHeaders(),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;
                if (res.ok) {
                    await cargarTodo(false);
                    ResiAlert.toast('Votación cerrada', 'INFO');
                }
            },
        });
    };

    const generarNombreSugeridoActa = (v: VotacionItem) => {
        const hoy = new Date().toISOString().split('T')[0];
        const tituloCorto = String(v.titulo || 'Votacion').slice(0, 32);
        return sanitizarNombrePdf(`Acta_Asamblea_${tituloCorto}_${hoy}`, `Acta_Asamblea_${v.id}`);
    };

    const abrirModalExportarActa = (v: VotacionItem) => {
        setActaExportando(v);
        setActaNombreArchivo(generarNombreSugeridoActa(v));
        setActaIncluirNominal((v.detalleVotos || []).length > 0);
    };

    const construirHtmlActaPdf = (v: VotacionItem, nombreDoc: string, incluirNominal: boolean): string => {
        const nombreCondo = session?.torre || `Residencial #${idResidencial}`;
        const fechaHoy = new Date().toLocaleString('es-DO', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
        const quorumPct = v.totalUnidades > 0 ? Math.round((v.totalVotos / v.totalUnidades) * 100) : 0;

        const opcionLider = [...(v.resultados || [])].sort((a, b) => b.votos - a.votos)[0];
        const textoGanadora =
            opcionLider && opcionLider.votos > 0
                ? `${opcionLider.opcion} (${opcionLider.porcentaje}%)`
                : 'Sin votos aún';

        const filasResultados = (v.resultados || [])
            .map(
                (r, idx) => `
                <tr ${idx % 2 !== 0 ? 'class="zebra"' : ''}>
                    <td><strong>${escapeHtml(r.opcion)}</strong></td>
                    <td>
                        <div class="bar-wrap">
                            <div class="bar-fill" style="width:${Math.min(100, Math.max(0, Number(r.porcentaje || 0)))}%;"></div>
                        </div>
                    </td>
                    <td class="num-plain">${escapeHtml(r.votos)}</td>
                    <td class="num">${escapeHtml(r.porcentaje)}%</td>
                </tr>`
            )
            .join('');

        const filasNominales =
            incluirNominal && (v.detalleVotos || []).length > 0
                ? (v.detalleVotos || [])
                    .map(
                        (dv, idx) => `
                        <tr ${idx % 2 !== 0 ? 'class="zebra"' : ''}>
                            <td><strong>${escapeHtml(dv.apto)}</strong></td>
                            <td>${escapeHtml(dv.nombreVotante || 'Propietario')}</td>
                            <td><span class="pill pill-mant">${escapeHtml(dv.opcionElegida)}</span></td>
                            <td>${escapeHtml(formatearFecha(dv.fechaVoto))}</td>
                        </tr>`
                    )
                    .join('')
                : '';

        return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(nombreDoc)}</title>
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
    .doc-title { font-size: 21px; font-weight: 900; margin: 4px 0 4px 0; color: #0F172A; }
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
        margin-bottom: 18px;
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
    .kpi.warn { border-top-color: #D97706; }
    .kpi-lbl { font-size: 10px; font-weight: 800; color: #64748B; text-transform: uppercase; }
    .kpi-val { font-size: 14px; font-weight: 900; color: #0F172A; margin-top: 3px; }
    .asunto-box {
        background: #F8FAFC;
        border: 1px solid #CBD5E1;
        border-left: 4px solid #1E1B4B;
        border-radius: 10px;
        padding: 12px 16px;
        margin-bottom: 18px;
    }
    .asunto-title { font-size: 15px; font-weight: 900; color: #0F172A; margin: 0 0 4px 0; }
    .asunto-desc { font-size: 12px; color: #475569; margin: 0; }
    .owner-banner {
        display: flex;
        justify-content: space-between;
        align-items: center;
        background: #1E1B4B;
        color: #FFFFFF;
        padding: 11px 16px;
        border-radius: 10px;
        margin-bottom: 10px;
        break-after: avoid;
        page-break-after: avoid;
    }
    .owner-banner h2 { margin: 0; font-size: 14px; font-weight: 800; }
    .owner-banner p { margin: 2px 0 0 0; font-size: 11px; color: #CBD5E1; }
    .owner-total { font-size: 14px; font-weight: 900; color: #6EE7B7; white-space: nowrap; }
    table {
        width: 100%;
        border-collapse: collapse;
        margin-bottom: 18px;
        font-size: 11.5px;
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
        padding: 8px;
        border-bottom: 1px solid #E2E8F0;
        vertical-align: middle;
    }
    tr.zebra td { background: #F8FAFC; }
    td.num { text-align: right; font-weight: 900; color: #059669; white-space: nowrap; }
    td.num-plain { text-align: center; font-weight: 700; color: #334155; white-space: nowrap; }
    .bar-wrap { width: 100%; height: 10px; background: #E2E8F0; border-radius: 6px; overflow: hidden; }
    .bar-fill { height: 100%; background: #0F766E; border-radius: 6px; }
    .pill {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 6px;
        font-size: 10px;
        font-weight: 800;
    }
    .pill-mant { background: #E0E7FF; color: #3730A3; }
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
            <div class="doc-brand">ResiFlow • Asamblea y Gobernanza</div>
            <h1 class="doc-title">Acta Certificada de Votación</h1>
            <p class="doc-sub">${escapeHtml(nombreCondo)} • Emitido el ${escapeHtml(fechaHoy)}</p>
        </div>
        <div class="doc-meta-box">
            <div><strong>Acta ID:</strong> #${escapeHtml(v.id)}</div>
            <div><strong>Estado:</strong> ${escapeHtml(v.estado)}</div>
            <div><strong>Solvencia:</strong> ${v.soloAlDia ? 'Solo apartamentos al día' : 'Todos los propietarios'}</div>
            ${v.fechaCierre ? `<div><strong>Cierre:</strong> ${escapeHtml(v.fechaCierre)}</div>` : ''}
        </div>
    </header>

    <section class="asunto-box">
        <div class="asunto-title">${escapeHtml(v.titulo)}</div>
        ${v.descripcion ? `<p class="asunto-desc">${escapeHtml(v.descripcion)}</p>` : ''}
    </section>

    <section class="kpi-grid">
        <div class="kpi total">
            <div class="kpi-lbl">Quórum Registrado</div>
            <div class="kpi-val">${v.totalVotos} / ${v.totalUnidades} (${quorumPct}%)</div>
        </div>
        <div class="kpi">
            <div class="kpi-lbl">Opción con Mayoría</div>
            <div class="kpi-val">${escapeHtml(textoGanadora)}</div>
        </div>
        <div class="kpi extra">
            <div class="kpi-lbl">Opciones Evaluadas</div>
            <div class="kpi-val">${(v.resultados || []).length} alternativas</div>
        </div>
        <div class="kpi warn">
            <div class="kpi-lbl">Estado del Proceso</div>
            <div class="kpi-val">${escapeHtml(v.estado)}</div>
        </div>
    </section>

    <section>
        <div class="owner-banner">
            <div>
                <h2>Resultados Consolidados</h2>
                <p>Conteo oficial certificado bajo regla de 1 voto único por apartamento</p>
            </div>
            <div class="owner-total">${v.totalVotos} Voto(s)</div>
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width:36%;">Opción</th>
                    <th>Distribución Visual</th>
                    <th style="width:76px;text-align:center;">Votos</th>
                    <th style="width:86px;text-align:right;">Porcentaje</th>
                </tr>
            </thead>
            <tbody>${filasResultados}</tbody>
        </table>
    </section>

    ${
            filasNominales
                ? `
    <section>
        <div class="owner-banner">
            <div>
                <h2>Detalle Nominal por Apartamento</h2>
                <p>Registro auditable de votos emitidos con fecha y hora</p>
            </div>
            <div class="owner-total">${(v.detalleVotos || []).length} Registro(s)</div>
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width:80px;">Apto</th>
                    <th>Propietario</th>
                    <th style="width:28%;">Opción Elegida</th>
                    <th style="width:130px;">Fecha / Hora</th>
                </tr>
            </thead>
            <tbody>${filasNominales}</tbody>
        </table>
    </section>`
                : ''
        }

    <footer class="footer-note">
        Documento generado digitalmente por ResiFlow • 1 voto único certificado por unidad • ${escapeHtml(nombreCondo)}
    </footer>
</body>
</html>`;
    };

    const ejecutarExportacionActaPdf = async (modo: ModoExportacionPdf = 'GUARDAR') => {
        if (!actaExportando) return;
        const nombreElegido = sanitizarNombrePdf(
            actaNombreArchivo.trim() || generarNombreSugeridoActa(actaExportando),
            `Acta_Asamblea_${actaExportando.id}`
        );

        setGenerandoActaPdf(true);
        try {
            const html = construirHtmlActaPdf(actaExportando, nombreElegido, actaIncluirNominal);
            const resultado = await exportarHtmlAPdf(html, nombreElegido, modo);

            if (resultado.cancelado) {
                ResiAlert.toast(resultado.mensaje || 'Guardado cancelado', 'INFO');
                return;
            }
            if (!resultado.ok) {
                ResiAlert.warning('Atención', resultado.mensaje || 'No se pudo completar la exportación.');
                return;
            }

            setActaExportando(null);
            if (Platform.OS === 'android' && modo === 'GUARDAR') {
                ResiAlert.success(
                    'Acta PDF Guardada',
                    `El archivo "${resultado.nombreFinal}" se guardó en la carpeta que seleccionaste.`
                );
            } else {
                ResiAlert.toast(resultado.mensaje || `Acta "${resultado.nombreFinal}" lista`, 'SUCCESS');
            }
        } catch (e) {
            console.error('Error exportando Acta PDF:', e);
            ResiAlert.error('Error al Exportar PDF', 'No se pudo guardar el acta en PDF. Verifica los permisos e intenta nuevamente.');
        } finally {
            setGenerandoActaPdf(false);
        }
    };

    // =========================================================================
    // 3. ACCIONES DOCUMENTOS DEL CONDOMINIO
    // =========================================================================
    const seleccionarArchivoDocumento = async () => {
        if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'application/pdf,image/*';
            input.onchange = (e: any) => {
                const file = e.target?.files?.[0];
                if (!file) return;
                setDocNombreArchivo(file.name);
                setDocTipoArchivo(file.type.includes('image') ? 'IMG' : 'PDF');
                const reader = new FileReader();
                reader.onload = () => setDocBase64(String(reader.result || ''));
                reader.readAsDataURL(file);
            };
            input.click();
            return;
        }

        try {
            const res = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'image/*'],
                copyToCacheDirectory: true,
            });
            if (!res.canceled && res.assets?.[0]) {
                const asset = res.assets[0];
                const b64 = await FileSystem.readAsStringAsync(asset.uri, {
                    encoding: FileSystem.EncodingType.Base64,
                });
                const esImg = String(asset.mimeType || '').includes('image');
                setDocNombreArchivo(asset.name || 'documento');
                setDocTipoArchivo(esImg ? 'IMG' : 'PDF');
                setDocBase64(`data:${asset.mimeType || 'application/pdf'};base64,${b64}`);
                ResiAlert.toast('Archivo adjuntado', 'SUCCESS');
            }
        } catch (e) {
            ResiAlert.error('Error', 'No se pudo leer el archivo seleccionado.');
        }
    };

    const subirDocumento = async () => {
        if (!docTitulo.trim() || !docBase64) {
            ResiAlert.warning('Datos Requeridos', 'Escribe un título y selecciona un PDF o imagen.');
            return;
        }
        setGuardandoDoc(true);
        try {
            const res = await fetch(`${API_BASE}/documentos`, {
                method: 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify({
                    idResidencial,
                    titulo: docTitulo.trim(),
                    descripcion: docDesc.trim(),
                    categoria: docCategoria,
                    tipoArchivo: docTipoArchivo,
                    archivoBase64: docBase64,
                }),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setModalDocVisible(false);
                setDocTitulo('');
                setDocDesc('');
                setDocNombreArchivo('');
                setDocBase64(null);
                await cargarTodo(false);
                ResiAlert.success('Documento Publicado', 'Ya está disponible para todos los residentes.');
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo subir el documento.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'Fallo al subir el archivo.');
        } finally {
            setGuardandoDoc(false);
        }
    };

    const abrirDocumento = async (doc: DocumentoItem) => {
        const url = resolverUrlArchivo(doc.archivoUrl);
        if (!url) return;
        if (String(doc.tipoArchivo || '').toUpperCase() === 'IMG') {
            setVisorImagenUrl(url);
            return;
        }
        try {
            if (Platform.OS === 'web' && typeof window !== 'undefined') {
                window.open(url, '_blank');
            } else {
                await Linking.openURL(url);
            }
        } catch (e) {
            ResiAlert.error('Error', 'No se pudo abrir el documento.');
        }
    };

    const eliminarDocumento = (doc: DocumentoItem) => {
        ResiAlert.confirm({
            titulo: 'Eliminar Documento',
            mensaje: `¿Retirar "${doc.titulo}" de la biblioteca del residencial?`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                const res = await fetch(`${API_BASE}/documentos/${doc.id}`, {
                    method: 'DELETE',
                    headers: SessionStore.getAuthHeaders(),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;
                if (res.ok) {
                    await cargarTodo(false);
                    ResiAlert.toast('Documento eliminado', 'INFO');
                }
            },
        });
    };

    // =========================================================================
    // 4. CONTACTOS DE EMERGENCIA
    // =========================================================================
    const guardarEmergencia = async () => {
        if (!emergNombre.trim() || !emergTel.trim()) {
            ResiAlert.warning('Campos Requeridos', 'Nombre y teléfono son obligatorios.');
            return;
        }
        setGuardandoEmerg(true);
        const payload = {
            idResidencial,
            nombre: emergNombre.trim(),
            rolServicio: emergRol.trim() || 'Servicio',
            telefono: emergTel.trim(),
            whatsapp: emergWa.trim() || emergTel.trim(),
            horario: emergHorario.trim() || '24/7',
            prioridad: emergEditando?.prioridad ?? 1,
        };
        try {
            const url = emergEditando ? `${API_BASE}/emergencias/${emergEditando.id}` : `${API_BASE}/emergencias`;
            const res = await fetch(url, {
                method: emergEditando ? 'PUT' : 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setModalEmergVisible(false);
                await cargarTodo(false);
                ResiAlert.toast(emergEditando ? 'Contacto actualizado' : 'Contacto agregado', 'SUCCESS');
            }
        } catch (e) {
            ResiAlert.error('Error', 'No se pudo guardar el contacto.');
        } finally {
            setGuardandoEmerg(false);
        }
    };

    const eliminarEmergencia = (c: EmergenciaItem) => {
        ResiAlert.confirm({
            titulo: 'Eliminar Contacto',
            mensaje: `¿Eliminar a "${c.nombre}" del directorio de emergencias?`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                const res = await fetch(`${API_BASE}/emergencias/${c.id}`, {
                    method: 'DELETE',
                    headers: SessionStore.getAuthHeaders(),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;
                if (res.ok) await cargarTodo(false);
            },
        });
    };

    const llamarTelefono = (tel: string) => {
        const limpio = tel.replace(/[^\d+]/g, '');
        void Linking.openURL(`tel:${limpio}`);
    };

    const abrirWhatsAppContacto = (tel: string, nombre: string) => {
        let num = tel.replace(/\D/g, '');
        if (num.length === 10 && /^(809|829|849)/.test(num)) num = `1${num}`;
        const url = `https://wa.me/${num}?text=${encodeURIComponent(`Hola ${nombre}, contacto desde ${session?.torre || 'el residencial'}.`)}`;
        if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank');
        else void Linking.openURL(url);
    };

    // =========================================================================
    // 5. VIGILANTES / PORTERÍA (SOLO ADMIN)
    // =========================================================================
    const guardarVigilante = async () => {
        if (!vigNombre.trim() || !vigUser.trim()) {
            ResiAlert.warning('Campos Requeridos', 'Nombre y usuario son obligatorios.');
            return;
        }
        if (!vigEditando && !vigPass.trim()) {
            ResiAlert.warning('Contraseña Requerida', 'Asigna una contraseña inicial para el vigilante.');
            return;
        }
        setGuardandoVig(true);
        const payload = {
            idResidencial,
            numApto: 'GARITA',
            nombre: vigNombre.trim(),
            username: vigUser.trim(),
            telefono: vigTel.trim() || '809-000-0000',
            rol: 'SEGURIDAD',
            estado: 'ACTIVO',
            passwordHash: vigPass.trim() || undefined,
        };
        try {
            const url = vigEditando ? `${API_BASE}/usuarios/${vigEditando.id}` : `${API_BASE}/usuarios`;
            const res = await fetch(url, {
                method: vigEditando ? 'PUT' : 'POST',
                headers: SessionStore.getAuthHeaders(true),
                body: JSON.stringify(payload),
            });
            if (SessionStore.handleUnauthorized(res.status, router)) return;
            if (res.ok) {
                setModalVigVisible(false);
                await cargarTodo(false);
                ResiAlert.success(
                    vigEditando ? 'Vigilante Actualizado' : 'Vigilante Creado',
                    `La cuenta @${vigUser.trim()} ya puede iniciar sesión en el Portal de Portería (escáner QR, visitas y paquetería).`
                );
            } else {
                const err = await res.json().catch(() => null);
                ResiAlert.error('Error', err?.message || 'No se pudo guardar el vigilante.');
            }
        } catch (e) {
            ResiAlert.error('Error de Red', 'Fallo al guardar.');
        } finally {
            setGuardandoVig(false);
        }
    };

    const eliminarVigilante = (v: VigilanteItem) => {
        ResiAlert.confirm({
            titulo: 'Revocar Acceso de Portería',
            mensaje: `¿Eliminar la cuenta de seguridad @${v.username} (${v.nombre})?`,
            textoConfirmar: 'Sí, Eliminar',
            peligro: true,
            onConfirm: async () => {
                const res = await fetch(`${API_BASE}/usuarios/${v.id}`, {
                    method: 'DELETE',
                    headers: SessionStore.getAuthHeaders(),
                });
                if (SessionStore.handleUnauthorized(res.status, router)) return;
                if (res.ok) await cargarTodo(false);
            },
        });
    };

    const paquetesEnRecepcion = paquetes.filter((p) => p.estado === 'EN_RECEPCION').length;
    const votacionesActivas = votaciones.filter((v) => v.estado === 'ACTIVA').length;
    const docsFiltrados = useMemo(
        () => (filtroCatDoc === 'TODOS' ? documentos : documentos.filter((d) => d.categoria === filtroCatDoc)),
        [documentos, filtroCatDoc]
    );
    const bottomSafeModal = Platform.OS === 'android' ? Math.max(insets.bottom + 18, 36) : Math.max(insets.bottom, 20);

    return (
        <ScrollView
            style={[styles.container, { backgroundColor: colors.bg }]}
            contentContainerStyle={styles.content}
            refreshControl={
                <RefreshControl
                    refreshing={refrescando}
                    onRefresh={() => {
                        setRefrescando(true);
                        void cargarTodo(false);
                    }}
                />
            }
        >
            {!ocultarCabecera && (
                <>
                    <View style={styles.headerRow}>
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.pageTitle, { color: colors.text }]}>Comunidad & Servicios</Text>
                            <Text style={[styles.pageSub, { color: colors.subText }]}>
                                Paquetería con PIN, votaciones de asamblea, documentos oficiales y emergencias
                            </Text>
                        </View>
                    </View>

                    {/* PESTAÑAS HORIZONTALES */}
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
                        style={{ maxHeight: 48 }}
                    >
                        {([
                            { id: 'PAQUETES', label: `Paquetes (${paquetesEnRecepcion})`, icon: 'package' },
                            { id: 'VOTACIONES', label: `Asamblea (${votacionesActivas})`, icon: 'check-square' },
                            { id: 'DOCUMENTOS', label: `Documentos (${documentos.length})`, icon: 'folder' },
                            { id: 'EMERGENCIAS', label: 'Emergencias', icon: 'phone-call' },
                            ...(esAdmin
                                ? [{ id: 'PORTERIA', label: `Portería (${vigilantes.length})`, icon: 'shield' }]
                                : []),
                        ] as const).map((t) => {
                            const activo = tab === t.id;
                            return (
                                <TouchableOpacity
                                    key={t.id}
                                    style={[
                                        styles.tabChip,
                                        { backgroundColor: colors.card, borderColor: colors.border },
                                        activo && { backgroundColor: colors.primary, borderColor: colors.primary },
                                    ]}
                                    onPress={() => setTab(t.id as any)}
                                >
                                    <Feather name={t.icon as any} size={14} color={activo ? '#FFFFFF' : colors.subText} />
                                    <Text style={[styles.tabChipTxt, { color: activo ? '#FFFFFF' : colors.text }]}>
                                        {t.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </>
            )}

            {cargando ? (
                <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 40 }} />
            ) : (
                <>
                    {/* ============================================================= */}
                    {/* TAB 1: PAQUETERÍA                                             */}
                    {/* ============================================================= */}
                    {tab === 'PAQUETES' && (
                        <View style={{ gap: 14 }}>
                            {esAdmin && (
                                <TouchableOpacity
                                    style={[styles.topActionBtn, { backgroundColor: '#0F766E' }]}
                                    onPress={() => setModalPaqVisible(true)}
                                >
                                    <Feather name="package" size={16} color="#FFFFFF" />
                                    <Text style={styles.topActionBtnTxt}>+ Registrar Paquete en Recepción</Text>
                                </TouchableOpacity>
                            )}

                            {paquetes.length === 0 ? (
                                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                    <Feather name="package" size={32} color={colors.subText} />
                                    <Text style={{ color: colors.subText, fontWeight: '700', marginTop: 8 }}>
                                        No hay paquetes registrados todavía.
                                    </Text>
                                </View>
                            ) : (
                                paquetes.map((p) => {
                                    const enRecepcion = p.estado === 'EN_RECEPCION';
                                    const fotoUrl = resolverUrlArchivo(p.fotoUrl);
                                    return (
                                        <View
                                            key={p.id}
                                            style={[
                                                styles.card,
                                                {
                                                    backgroundColor: colors.card,
                                                    borderColor: enRecepcion ? '#0F766E' : colors.border,
                                                },
                                            ]}
                                        >
                                            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                                                {fotoUrl ? (
                                                    <TouchableOpacity onPress={() => setVisorImagenUrl(fotoUrl)}>
                                                        <Image
                                                            source={{ uri: fotoUrl }}
                                                            style={{ width: 64, height: 64, borderRadius: 12 }}
                                                        />
                                                    </TouchableOpacity>
                                                ) : (
                                                    <View style={[styles.iconSquare, { backgroundColor: '#0F766E20' }]}>
                                                        <Feather name="package" size={24} color="#0F766E" />
                                                    </View>
                                                )}

                                                <View style={{ flex: 1 }}>
                                                    <View
                                                        style={{
                                                            flexDirection: 'row',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'center',
                                                            gap: 6,
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                                                            {p.courier} • Apto {p.apto}
                                                        </Text>
                                                        <View
                                                            style={[
                                                                styles.badge,
                                                                { backgroundColor: enRecepcion ? colors.warningBg : colors.successBg },
                                                            ]}
                                                        >
                                                            <Text
                                                                style={{
                                                                    fontSize: 10,
                                                                    fontWeight: '800',
                                                                    color: enRecepcion ? colors.warning : colors.success,
                                                                }}
                                                            >
                                                                {enRecepcion ? 'EN RECEPCIÓN' : 'ENTREGADO'}
                                                            </Text>
                                                        </View>
                                                    </View>

                                                    {p.descripcion ? (
                                                        <Text style={{ fontSize: 12, color: colors.subText, marginTop: 3 }}>
                                                            {p.descripcion}
                                                        </Text>
                                                    ) : null}
                                                    <Text style={{ fontSize: 11, color: colors.subText, marginTop: 3 }}>
                                                        Recibido: {formatearFecha(p.fechaRecepcion)}
                                                    </Text>

                                                    {enRecepcion && p.pinRetiro && (
                                                        <View style={[styles.pinBanner, { backgroundColor: colors.primarySoft }]}>
                                                            <Feather name="key" size={14} color={colors.primary} />
                                                            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                                                                PIN de Retiro:
                                                            </Text>
                                                            <Text
                                                                style={{
                                                                    fontSize: 18,
                                                                    fontWeight: '900',
                                                                    color: colors.primary,
                                                                    letterSpacing: 3,
                                                                }}
                                                            >
                                                                {p.pinRetiro}
                                                            </Text>
                                                        </View>
                                                    )}

                                                    {!enRecepcion && (
                                                        <Text style={{ fontSize: 11, color: colors.success, fontWeight: '700', marginTop: 4 }}>
                                                            ✓ Retirado por: {p.retiradoPor} ({formatearFecha(p.fechaEntrega)})
                                                        </Text>
                                                    )}
                                                </View>
                                            </View>

                                            {esAdmin && (
                                                <View style={[styles.cardActions, { borderTopColor: colors.inputBg }]}>
                                                    {enRecepcion && (
                                                        <TouchableOpacity
                                                            style={[styles.smallBtn, { flex: 1, backgroundColor: '#0F766E' }]}
                                                            onPress={() => {
                                                                setPaqEntregando(p);
                                                                setPinEntrega('');
                                                                setRetiradoPor('');
                                                                setSinPinEntrega(false);
                                                            }}
                                                        >
                                                            <Feather name="check-circle" size={14} color="#FFFFFF" />
                                                            <Text style={styles.smallBtnTxt}>Marcar Entregado</Text>
                                                        </TouchableOpacity>
                                                    )}
                                                    <TouchableOpacity
                                                        style={[styles.smallBtn, { backgroundColor: colors.dangerBg }]}
                                                        onPress={() => eliminarPaquete(p)}
                                                    >
                                                        <Feather name="trash-2" size={14} color={colors.danger} />
                                                    </TouchableOpacity>
                                                </View>
                                            )}
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    )}

                    {/* ============================================================= */}
                    {/* TAB 2: VOTACIONES DE ASAMBLEA                                 */}
                    {/* ============================================================= */}
                    {tab === 'VOTACIONES' && (
                        <View style={{ gap: 14 }}>
                            {esAdmin && (
                                <TouchableOpacity
                                    style={[styles.topActionBtn, { backgroundColor: colors.primary }]}
                                    onPress={() => setModalVotVisible(true)}
                                >
                                    <Feather name="plus-circle" size={16} color="#FFFFFF" />
                                    <Text style={styles.topActionBtnTxt}>+ Nueva Votación de Asamblea</Text>
                                </TouchableOpacity>
                            )}

                            {esInquilino && (
                                <View style={[styles.infoPill, { backgroundColor: colors.primarySoft }]}>
                                    <Feather name="info" size={15} color={colors.primary} />
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary, flex: 1 }}>
                                        Puedes consultar las decisiones de la comunidad; el voto oficial está reservado a propietarios (1 voto por apartamento).
                                    </Text>
                                </View>
                            )}

                            {votaciones.length === 0 ? (
                                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                    <Feather name="check-square" size={32} color={colors.subText} />
                                    <Text style={{ color: colors.subText, fontWeight: '700', marginTop: 8 }}>
                                        No hay votaciones de asamblea creadas todavía.
                                    </Text>
                                </View>
                            ) : (
                                votaciones.map((v) => {
                                    const activa = v.estado === 'ACTIVA';
                                    const puedeVotar = activa && !v.yaVoto && !esInquilino;
                                    const expandida = votacionExpandidaId === v.id;

                                    return (
                                        <View
                                            key={v.id}
                                            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
                                        >
                                            <View
                                                style={{
                                                    flexDirection: 'row',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'flex-start',
                                                    gap: 8,
                                                }}
                                            >
                                                <View style={{ flex: 1 }}>
                                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                                                        <View style={[styles.badge, { backgroundColor: activa ? colors.successBg : colors.inputBg }]}>
                                                            <Text
                                                                style={{
                                                                    fontSize: 10,
                                                                    fontWeight: '800',
                                                                    color: activa ? colors.success : colors.subText,
                                                                }}
                                                            >
                                                                {activa ? '● ACTIVA' : 'CERRADA'}
                                                            </Text>
                                                        </View>
                                                        {v.soloAlDia && (
                                                            <View style={[styles.badge, { backgroundColor: colors.warningBg }]}>
                                                                <Text style={{ fontSize: 10, fontWeight: '800', color: colors.warning }}>
                                                                    SOLO AL DÍA
                                                                </Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                                                        {v.titulo}
                                                    </Text>
                                                    {v.descripcion ? (
                                                        <Text style={{ fontSize: 12, color: colors.subText, marginTop: 3 }}>
                                                            {v.descripcion}
                                                        </Text>
                                                    ) : null}
                                                    <Text style={{ fontSize: 11, color: colors.subText, marginTop: 4, fontWeight: '700' }}>
                                                        Participación: {v.totalVotos} de {v.totalUnidades} apartamentos
                                                        {v.fechaCierre ? ` • Cierre: ${v.fechaCierre}` : ''}
                                                    </Text>
                                                </View>
                                            </View>

                                            {/* OPCIONES CON BARRA DE RESULTADOS EN VIVO */}
                                            <View style={{ gap: 8, marginTop: 14 }}>
                                                {v.resultados.map((res) => {
                                                    const esMiEleccion = v.miVoto && v.miVoto.toLowerCase() === res.opcion.toLowerCase();
                                                    return (
                                                        <TouchableOpacity
                                                            key={res.opcion}
                                                            activeOpacity={puedeVotar ? 0.75 : 1}
                                                            disabled={!puedeVotar || votandoId === v.id}
                                                            onPress={() => puedeVotar && emitirVoto(v, res.opcion)}
                                                            style={[
                                                                styles.voteOptionCard,
                                                                {
                                                                    backgroundColor: colors.inputBg,
                                                                    borderColor: esMiEleccion ? colors.primary : colors.border,
                                                                },
                                                            ]}
                                                        >
                                                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                                                                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                                                                    {esMiEleccion ? '✓ ' : ''}{res.opcion}
                                                                </Text>
                                                                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>
                                                                    {res.porcentaje}% ({res.votos})
                                                                </Text>
                                                            </View>
                                                            <View style={[styles.barTrack, { backgroundColor: colors.card }]}>
                                                                <View
                                                                    style={[
                                                                        styles.barFill,
                                                                        {
                                                                            width: `${res.porcentaje}%`,
                                                                            backgroundColor: esMiEleccion ? colors.primary : '#0F766E',
                                                                        },
                                                                    ]}
                                                                />
                                                            </View>
                                                            {puedeVotar && (
                                                                <Text style={{ fontSize: 10, fontWeight: '700', color: colors.primary, marginTop: 4 }}>
                                                                    Toca para votar por esta opción
                                                                </Text>
                                                            )}
                                                        </TouchableOpacity>
                                                    );
                                                })}
                                            </View>

                                            {v.yaVoto && (
                                                <Text style={{ fontSize: 11, fontWeight: '800', color: colors.success, marginTop: 10 }}>
                                                    ✓ Tu apartamento ya emitió su voto: "{v.miVoto}"
                                                </Text>
                                            )}

                                            {/* ACCIONES DE ACTA Y GESTIÓN */}
                                            <View style={[styles.cardActions, { borderTopColor: colors.inputBg }]}>
                                                <TouchableOpacity
                                                    style={[styles.smallBtn, { flex: 1, backgroundColor: colors.primarySoft }]}
                                                    onPress={() => abrirModalExportarActa(v)}
                                                >
                                                    <Feather name="download" size={14} color={colors.primary} />
                                                    <Text style={[styles.smallBtnTxt, { color: colors.primary }]}>Acta PDF</Text>
                                                </TouchableOpacity>

                                                {esAdmin && (
                                                    <>
                                                        <TouchableOpacity
                                                            style={[styles.smallBtn, { backgroundColor: colors.inputBg }]}
                                                            onPress={() => setVotacionExpandidaId(expandida ? null : v.id)}
                                                        >
                                                            <Feather name={expandida ? 'chevron-up' : 'list'} size={14} color={colors.text} />
                                                            <Text style={[styles.smallBtnTxt, { color: colors.text }]}>Votos</Text>
                                                        </TouchableOpacity>

                                                        {activa && (
                                                            <TouchableOpacity
                                                                style={[styles.smallBtn, { backgroundColor: colors.dangerBg }]}
                                                                onPress={() => cerrarVotacion(v)}
                                                            >
                                                                <Feather name="lock" size={14} color={colors.danger} />
                                                                <Text style={[styles.smallBtnTxt, { color: colors.danger }]}>Cerrar</Text>
                                                            </TouchableOpacity>
                                                        )}
                                                    </>
                                                )}
                                            </View>

                                            {esAdmin && expandida && (
                                                <View style={[styles.nominalBox, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                                    {v.detalleVotos.length === 0 ? (
                                                        <Text style={{ fontSize: 12, color: colors.subText, paddingVertical: 8 }}>
                                                            Aún no se han emitido votos.
                                                        </Text>
                                                    ) : (
                                                        v.detalleVotos.map((dv) => (
                                                            <View key={dv.id} style={[styles.nominalRow, { borderBottomColor: colors.border }]}>
                                                                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                                                    Apto {dv.apto} ({dv.nombreVotante})
                                                                </Text>
                                                                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>
                                                                    {dv.opcionElegida}
                                                                </Text>
                                                            </View>
                                                        ))
                                                    )}
                                                </View>
                                            )}
                                        </View>
                                    );
                                })
                            )}
                        </View>
                    )}

                    {/* ============================================================= */}
                    {/* TAB 3: BIBLIOTECA DE DOCUMENTOS                               */}
                    {/* ============================================================= */}
                    {tab === 'DOCUMENTOS' && (
                        <View style={{ gap: 14 }}>
                            {esAdmin && (
                                <TouchableOpacity
                                    style={[styles.topActionBtn, { backgroundColor: colors.primary }]}
                                    onPress={() => setModalDocVisible(true)}
                                >
                                    <Feather name="upload" size={16} color="#FFFFFF" />
                                    <Text style={styles.topActionBtnTxt}>+ Subir Documento (PDF / Imagen)</Text>
                                </TouchableOpacity>
                            )}

                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                {['TODOS', ...CATEGORIAS_DOC].map((cat) => (
                                    <TouchableOpacity
                                        key={cat}
                                        style={[
                                            styles.filterPill,
                                            { backgroundColor: colors.card, borderColor: colors.border },
                                            filtroCatDoc === cat && { backgroundColor: colors.text, borderColor: colors.text },
                                        ]}
                                        onPress={() => setFiltroCatDoc(cat)}
                                    >
                                        <Text
                                            style={{
                                                fontSize: 11,
                                                fontWeight: '800',
                                                color: filtroCatDoc === cat ? colors.bg : colors.subText,
                                            }}
                                        >
                                            {cat}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {docsFiltrados.length === 0 ? (
                                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                    <Feather name="folder" size={32} color={colors.subText} />
                                    <Text style={{ color: colors.subText, fontWeight: '700', marginTop: 8 }}>
                                        No hay documentos publicados en esta categoría.
                                    </Text>
                                </View>
                            ) : (
                                docsFiltrados.map((d) => (
                                    <View key={d.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                                            <View style={[styles.iconSquare, { backgroundColor: colors.primarySoft }]}>
                                                <Feather
                                                    name={d.tipoArchivo === 'IMG' ? 'image' : 'file-text'}
                                                    size={22}
                                                    color={colors.primary}
                                                />
                                            </View>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: colors.primary }}>
                                                    {d.categoria} • {d.tipoArchivo}
                                                </Text>
                                                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
                                                    {d.titulo}
                                                </Text>
                                                {d.descripcion ? (
                                                    <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }}>
                                                        {d.descripcion}
                                                    </Text>
                                                ) : null}
                                            </View>
                                        </View>

                                        <View style={[styles.cardActions, { borderTopColor: colors.inputBg }]}>
                                            <TouchableOpacity
                                                style={[styles.smallBtn, { flex: 1, backgroundColor: colors.primarySoft }]}
                                                onPress={() => void abrirDocumento(d)}
                                            >
                                                <Feather name="external-link" size={14} color={colors.primary} />
                                                <Text style={[styles.smallBtnTxt, { color: colors.primary }]}>
                                                    Abrir / Descargar
                                                </Text>
                                            </TouchableOpacity>
                                            {esAdmin && (
                                                <TouchableOpacity
                                                    style={[styles.smallBtn, { backgroundColor: colors.dangerBg }]}
                                                    onPress={() => eliminarDocumento(d)}
                                                >
                                                    <Feather name="trash-2" size={14} color={colors.danger} />
                                                </TouchableOpacity>
                                            )}
                                        </View>
                                    </View>
                                ))
                            )}
                        </View>
                    )}

                    {/* ============================================================= */}
                    {/* TAB 4: CONTACTOS DE EMERGENCIA                                */}
                    {/* ============================================================= */}
                    {tab === 'EMERGENCIAS' && (
                        <View style={{ gap: 14 }}>
                            {esAdmin && (
                                <TouchableOpacity
                                    style={[styles.topActionBtn, { backgroundColor: colors.danger }]}
                                    onPress={() => {
                                        setEmergEditando(null);
                                        setEmergNombre('');
                                        setEmergRol('');
                                        setEmergTel('');
                                        setEmergWa('');
                                        setEmergHorario('24/7');
                                        setModalEmergVisible(true);
                                    }}
                                >
                                    <Feather name="phone-call" size={16} color="#FFFFFF" />
                                    <Text style={styles.topActionBtnTxt}>+ Agregar Contacto de Emergencia / Técnico</Text>
                                </TouchableOpacity>
                            )}

                            {emergencias.length === 0 ? (
                                <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                    <Feather name="phone-call" size={32} color={colors.subText} />
                                    <Text style={{ color: colors.subText, fontWeight: '700', marginTop: 8 }}>
                                        Aún no hay contactos de emergencia registrados.
                                    </Text>
                                </View>
                            ) : (
                                emergencias.map((c) => (
                                    <View key={c.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 10, fontWeight: '800', color: colors.danger }}>
                                                    {c.rolServicio.toUpperCase()}{c.horario ? ` • ${c.horario}` : ''}
                                                </Text>
                                                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 2 }}>
                                                    {c.nombre}
                                                </Text>
                                                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.subText, marginTop: 2 }}>
                                                    {c.telefono}
                                                </Text>
                                            </View>
                                            {esAdmin && (
                                                <TouchableOpacity
                                                    style={[styles.smallBtn, { backgroundColor: colors.dangerBg }]}
                                                    onPress={() => eliminarEmergencia(c)}
                                                >
                                                    <Feather name="trash-2" size={14} color={colors.danger} />
                                                </TouchableOpacity>
                                            )}
                                        </View>

                                        <View style={[styles.cardActions, { borderTopColor: colors.inputBg }]}>
                                            <TouchableOpacity
                                                style={[styles.smallBtn, { flex: 1, backgroundColor: colors.primarySoft }]}
                                                onPress={() => llamarTelefono(c.telefono)}
                                            >
                                                <Feather name="phone" size={14} color={colors.primary} />
                                                <Text style={[styles.smallBtnTxt, { color: colors.primary }]}>Llamar</Text>
                                            </TouchableOpacity>
                                            <TouchableOpacity
                                                style={[styles.smallBtn, { flex: 1, backgroundColor: colors.successBg }]}
                                                onPress={() => abrirWhatsAppContacto(c.whatsapp || c.telefono, c.nombre)}
                                            >
                                                <Feather name="message-circle" size={14} color={colors.success} />
                                                <Text style={[styles.smallBtnTxt, { color: colors.success }]}>WhatsApp</Text>
                                            </TouchableOpacity>
                                        </View>
                                    </View>
                                ))
                            )}
                        </View>
                    )}

                    {/* ============================================================= */}
                    {/* TAB 5: PORTERÍA Y VIGILANTES (SOLO ADMIN)                     */}
                    {/* ============================================================= */}
                    {tab === 'PORTERIA' && esAdmin && (
                        <View style={{ gap: 14 }}>
                            <TouchableOpacity
                                style={[styles.topActionBtn, { backgroundColor: '#1E1B4B' }]}
                                onPress={() => {
                                    setVigEditando(null);
                                    setVigNombre('');
                                    setVigUser('');
                                    setVigTel('');
                                    setVigPass('');
                                    setModalVigVisible(true);
                                }}
                            >
                                <MaterialCommunityIcons name="shield-plus" size={18} color="#4ADE80" />
                                <Text style={styles.topActionBtnTxt}>+ Crear Cuenta de Seguridad / Portería</Text>
                            </TouchableOpacity>

                            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 10 }}>
                                    Personal de Garita Activo ({vigilantes.length})
                                </Text>
                                {vigilantes.length === 0 ? (
                                    <Text style={{ fontSize: 12, color: colors.subText }}>
                                        Crea una cuenta con rol SEGURIDAD para que el vigilante entre al modo escáner QR, visitas y paquetería desde su celular o tablet.
                                    </Text>
                                ) : (
                                    vigilantes.map((v) => (
                                        <View key={v.id} style={[styles.nominalRow, { borderBottomColor: colors.inputBg, paddingVertical: 10 }]}>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                                                    {v.nombre}
                                                </Text>
                                                <Text style={{ fontSize: 12, color: colors.subText }}>
                                                    Usuario: @{v.username} • {v.telefono || 'Sin tel.'}
                                                </Text>
                                            </View>
                                            <View style={{ flexDirection: 'row', gap: 6 }}>
                                                <TouchableOpacity
                                                    style={[styles.smallBtn, { backgroundColor: colors.primarySoft }]}
                                                    onPress={() => {
                                                        setVigEditando(v);
                                                        setVigNombre(v.nombre);
                                                        setVigUser(v.username);
                                                        setVigTel(v.telefono || '');
                                                        setVigPass('');
                                                        setModalVigVisible(true);
                                                    }}
                                                >
                                                    <Feather name="edit-2" size={13} color={colors.primary} />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={[styles.smallBtn, { backgroundColor: colors.dangerBg }]}
                                                    onPress={() => eliminarVigilante(v)}
                                                >
                                                    <Feather name="trash-2" size={13} color={colors.danger} />
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    ))
                                )}
                            </View>

                            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                                <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 10 }}>
                                    Últimas Visitas Registradas en Portería ({visitas.length})
                                </Text>
                                {visitas.length === 0 ? (
                                    <Text style={{ fontSize: 12, color: colors.subText }}>
                                        Aún no hay entradas manuales registradas.
                                    </Text>
                                ) : (
                                    visitas.slice(0, 15).map((vis) => (
                                        <View key={vis.id} style={[styles.nominalRow, { borderBottomColor: colors.inputBg, paddingVertical: 8 }]}>
                                            <View style={{ flex: 1 }}>
                                                <Text style={{ fontSize: 13, fontWeight: '800', color: colors.text }}>
                                                    Apto {vis.apto} • {vis.nombreVisitante}
                                                </Text>
                                                <Text style={{ fontSize: 11, color: colors.subText }}>
                                                    Entrada: {formatearFecha(vis.fechaEntrada)}
                                                    {vis.placaVehiculo ? ` • Placa: ${vis.placaVehiculo}` : ''}
                                                </Text>
                                            </View>
                                            <Text
                                                style={{
                                                    fontSize: 10,
                                                    fontWeight: '800',
                                                    color: vis.estado === 'EN_SITIO' ? colors.warning : colors.success,
                                                }}
                                            >
                                                {vis.estado === 'EN_SITIO' ? 'EN SITIO' : 'SALIÓ'}
                                            </Text>
                                        </View>
                                    ))
                                )}
                            </View>
                        </View>
                    )}
                </>
            )}

            {/* ==================== MODALES ==================== */}

            {/* MODAL EXPORTAR ACTA PDF (NOMBRE PERSONALIZADO + CARPETA ANDROID) */}
            {actaExportando && (
                <Modal
                    visible={true}
                    transparent
                    statusBarTranslucent
                    animationType="fade"
                    onRequestClose={() => setActaExportando(null)}
                >
                    <KeyboardAvoidingView
                        style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]}
                        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    >
                        <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, maxWidth: 500 }]}>
                            <View style={styles.modalHeader}>
                                <View style={{ flex: 1, paddingRight: 10 }}>
                                    <Text style={[styles.modalTitle, { color: colors.text }]}>
                                        Exportar Acta de Asamblea (PDF)
                                    </Text>
                                    <Text style={{ fontSize: 12, color: colors.subText, marginTop: 2 }} numberOfLines={2}>
                                        {actaExportando.titulo}
                                    </Text>
                                </View>
                                <TouchableOpacity onPress={() => setActaExportando(null)}>
                                    <Feather name="x" size={20} color={colors.subText} />
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>Nombre del archivo PDF</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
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
                                    value={actaNombreArchivo}
                                    onChangeText={setActaNombreArchivo}
                                    placeholder="Ej: Acta_Asamblea_Porton_2026"
                                    placeholderTextColor={colors.subText}
                                    autoCapitalize="none"
                                />
                                <View style={[styles.extBadge, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.subText }}>.pdf</Text>
                                </View>
                            </View>

                            {(actaExportando.detalleVotos || []).length > 0 && (
                                <View style={[styles.switchRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                    <View style={{ flex: 1, paddingRight: 10 }}>
                                        <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                            Incluir detalle nominal por apartamento ({actaExportando.detalleVotos.length})
                                        </Text>
                                        <Text style={{ fontSize: 11, color: colors.subText }}>
                                            Muestra la tabla con cada apartamento, votante y fecha/hora.
                                        </Text>
                                    </View>
                                    <Switch
                                        value={actaIncluirNominal}
                                        onValueChange={setActaIncluirNominal}
                                        trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                        thumbColor="#FFFFFF"
                                    />
                                </View>
                            )}

                            <View style={[styles.pdfPreviewBox, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
                                <Text style={{ fontSize: 10.5, fontWeight: '900', color: colors.primary }}>
                                    RESUMEN DEL ACTA CERTIFICADA
                                </Text>
                                <Text style={{ fontSize: 13.5, fontWeight: '900', color: colors.text, marginTop: 3 }}>
                                    Quórum: {actaExportando.totalVotos} de {actaExportando.totalUnidades} apartamentos (
                                    {actaExportando.totalUnidades > 0
                                        ? Math.round((actaExportando.totalVotos / actaExportando.totalUnidades) * 100)
                                        : 0}
                                    %)
                                </Text>
                                <Text style={{ fontSize: 11.5, color: colors.subText, marginTop: 2 }}>
                                    Estado: {actaExportando.estado} • {(actaExportando.resultados || []).length} opciones
                                </Text>
                            </View>

                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                                <TouchableOpacity
                                    style={[styles.cancelBtn, { backgroundColor: colors.inputBg, minWidth: 90 }]}
                                    onPress={() => setActaExportando(null)}
                                >
                                    <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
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
                                            generandoActaPdf && { opacity: 0.6 },
                                        ]}
                                        disabled={generandoActaPdf}
                                        onPress={() => void ejecutarExportacionActaPdf('COMPARTIR')}
                                    >
                                        <Feather name="share-2" size={14} color="#FFFFFF" />
                                        <Text style={styles.saveBtnTxt}>Compartir</Text>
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
                                            gap: 6,
                                        },
                                        generandoActaPdf && { opacity: 0.6 },
                                    ]}
                                    disabled={generandoActaPdf}
                                    onPress={() => void ejecutarExportacionActaPdf('GUARDAR')}
                                >
                                    {generandoActaPdf ? (
                                        <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                        <Feather name="download" size={14} color="#FFFFFF" />
                                    )}
                                    <Text style={styles.saveBtnTxt}>
                                        {generandoActaPdf
                                            ? 'Generando...'
                                            : Platform.OS === 'android'
                                                ? 'Guardar PDF'
                                                : 'Descargar PDF'}
                                    </Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    </KeyboardAvoidingView>
                </Modal>
            )}

            {/* MODAL NUEVO PAQUETE (ADMIN) */}
            <Modal visible={modalPaqVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setModalPaqVisible(false)}>
                <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: colors.text }]}>Registrar Paquete</Text>
                            <TouchableOpacity onPress={() => setModalPaqVisible(false)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>
                        <Text style={[styles.label, { color: colors.text }]}>Apartamento Destinatario *</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={paqApto}
                            onChangeText={setPaqApto}
                            placeholder="Ej: A-1"
                            placeholderTextColor={colors.subText}
                            autoCapitalize="characters"
                        />

                        <Text style={[styles.label, { color: colors.text }]}>Courier</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                            {COURIERS.map((c) => (
                                <TouchableOpacity
                                    key={c}
                                    style={[
                                        styles.filterPill,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                        paqCourier === c && { backgroundColor: '#0F766E', borderColor: '#0F766E' },
                                    ]}
                                    onPress={() => setPaqCourier(c)}
                                >
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: paqCourier === c ? '#FFFFFF' : colors.text }}>
                                        {c}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>

                        <Text style={[styles.label, { color: colors.text }]}>Descripción (Opcional)</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={paqDesc}
                            onChangeText={setPaqDesc}
                            placeholder="Ej: Caja grande / Sobre"
                            placeholderTextColor={colors.subText}
                        />

                        <TouchableOpacity
                            style={[styles.uploadDashed, { borderColor: '#0F766E', backgroundColor: '#0F766E15' }]}
                            onPress={() => void seleccionarFotoPaquete()}
                        >
                            <Feather name="image" size={16} color="#0F766E" />
                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#0F766E' }}>
                                {paqFotoUri ? 'Foto Adjuntada ✓ (Cambiar)' : 'Adjuntar Foto del Paquete (Opcional)'}
                            </Text>
                        </TouchableOpacity>

                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalPaqVisible(false)}>
                                <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: '#0F766E' }]} disabled={guardandoPaq} onPress={() => void guardarPaqueteAdmin()}>
                                <Text style={styles.saveBtnTxt}>{guardandoPaq ? 'Guardando...' : 'Registrar y Enviar PIN'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL ENTREGAR PAQUETE (ADMIN) */}
            <Modal visible={paqEntregando !== null} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setPaqEntregando(null)}>
                <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: colors.text }]}>Entregar • Apto {paqEntregando?.apto}</Text>
                            <TouchableOpacity onPress={() => setPaqEntregando(null)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                            <TouchableOpacity
                                style={[
                                    styles.filterPill,
                                    {
                                        flex: 1,
                                        alignItems: 'center',
                                        backgroundColor: !sinPinEntrega ? colors.primary : colors.inputBg,
                                        borderColor: colors.border,
                                    },
                                ]}
                                onPress={() => setSinPinEntrega(false)}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '800', color: !sinPinEntrega ? '#FFFFFF' : colors.subText }}>
                                    Con PIN
                                </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.filterPill,
                                    {
                                        flex: 1,
                                        alignItems: 'center',
                                        backgroundColor: sinPinEntrega ? colors.text : colors.inputBg,
                                        borderColor: colors.border,
                                    },
                                ]}
                                onPress={() => setSinPinEntrega(true)}
                            >
                                <Text style={{ fontSize: 12, fontWeight: '800', color: sinPinEntrega ? colors.bg : colors.subText }}>
                                    Sin PIN
                                </Text>
                            </TouchableOpacity>
                        </View>
                        {!sinPinEntrega && (
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        backgroundColor: colors.inputBg,
                                        borderColor: colors.border,
                                        color: colors.text,
                                        textAlign: 'center',
                                        fontSize: 20,
                                        fontWeight: '900',
                                        letterSpacing: 6,
                                    },
                                ]}
                                keyboardType="number-pad"
                                maxLength={4}
                                value={pinEntrega}
                                onChangeText={setPinEntrega}
                                placeholder="PIN (4 dígitos)"
                                placeholderTextColor={colors.subText}
                            />
                        )}
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={retiradoPor}
                            onChangeText={setRetiradoPor}
                            placeholder={sinPinEntrega ? 'Nombre de quien retira *' : 'Nombre de quien retira (Opcional)'}
                            placeholderTextColor={colors.subText}
                        />
                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setPaqEntregando(null)}>
                                <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: '#0F766E' }]} disabled={entregandoPaq} onPress={() => void confirmarEntregaPaq()}>
                                <Text style={styles.saveBtnTxt}>{entregandoPaq ? 'Guardando...' : 'Confirmar Entrega'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL NUEVA VOTACIÓN (ADMIN) */}
            <Modal visible={modalVotVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setModalVotVisible(false)}>
                <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border, maxHeight: '88%' }]}>
                        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                            <View style={styles.modalHeader}>
                                <Text style={[styles.modalTitle, { color: colors.text }]}>Nueva Votación de Asamblea</Text>
                                <TouchableOpacity onPress={() => setModalVotVisible(false)}>
                                    <Feather name="x" size={20} color={colors.subText} />
                                </TouchableOpacity>
                            </View>
                            <Text style={[styles.label, { color: colors.text }]}>Pregunta / Asunto *</Text>
                            <TextInput
                                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                value={votTitulo}
                                onChangeText={setVotTitulo}
                                placeholder="Ej: ¿Aprobar cambio de portón eléctrico?"
                                placeholderTextColor={colors.subText}
                            />
                            <Text style={[styles.label, { color: colors.text }]}>Descripción / Presupuesto</Text>
                            <TextInput
                                style={[
                                    styles.input,
                                    {
                                        height: 66,
                                        paddingTop: 10,
                                        textAlignVertical: 'top',
                                        backgroundColor: colors.inputBg,
                                        borderColor: colors.border,
                                        color: colors.text,
                                    },
                                ]}
                                multiline
                                value={votDesc}
                                onChangeText={setVotDesc}
                                placeholder="Detalles para que los propietarios decidan"
                                placeholderTextColor={colors.subText}
                            />

                            <Text style={[styles.label, { color: colors.text }]}>Opciones de Voto</Text>
                            {votOpciones.map((op, idx) => (
                                <View key={idx} style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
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
                                        value={op}
                                        onChangeText={(txt) => setVotOpciones((prev) => prev.map((x, i) => (i === idx ? txt : x)))}
                                        placeholder={`Opción ${idx + 1}`}
                                        placeholderTextColor={colors.subText}
                                    />
                                    {votOpciones.length > 2 && (
                                        <TouchableOpacity
                                            style={[styles.smallBtn, { backgroundColor: colors.dangerBg }]}
                                            onPress={() => setVotOpciones((prev) => prev.filter((_, i) => i !== idx))}
                                        >
                                            <Feather name="x" size={15} color={colors.danger} />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            ))}
                            <TouchableOpacity
                                style={[styles.uploadDashed, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}
                                onPress={() => setVotOpciones((prev) => [...prev, ''])}
                            >
                                <Feather name="plus" size={15} color={colors.primary} />
                                <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }}>Agregar otra opción</Text>
                            </TouchableOpacity>

                            <View style={[styles.switchRow, { backgroundColor: colors.inputBg, borderColor: colors.border }]}>
                                <View style={{ flex: 1, paddingRight: 10 }}>
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>Solo apartamentos al día</Text>
                                    <Text style={{ fontSize: 11, color: colors.subText }}>Bloquea el voto a unidades en mora de mantenimiento</Text>
                                </View>
                                <Switch
                                    value={votSoloAlDia}
                                    onValueChange={setVotSoloAlDia}
                                    trackColor={{ false: '#CBD5E1', true: colors.primary }}
                                    thumbColor="#FFFFFF"
                                />
                            </View>

                            <Text style={[styles.label, { color: colors.text }]}>Fecha límite (Opcional)</Text>
                            <TextInput
                                style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                value={votFechaCierre}
                                onChangeText={setVotFechaCierre}
                                placeholder="YYYY-MM-DD"
                                placeholderTextColor={colors.subText}
                            />

                            <View style={styles.modalFooter}>
                                <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalVotVisible(false)}>
                                    <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.saveBtn, { backgroundColor: colors.primary }]} disabled={guardandoVot} onPress={() => void crearVotacion()}>
                                    <Text style={styles.saveBtnTxt}>{guardandoVot ? 'Publicando...' : 'Abrir Votación'}</Text>
                                </TouchableOpacity>
                            </View>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL SUBIR DOCUMENTO (ADMIN) */}
            <Modal visible={modalDocVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setModalDocVisible(false)}>
                <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: colors.text }]}>Subir Documento Oficial</Text>
                            <TouchableOpacity onPress={() => setModalDocVisible(false)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>
                        <Text style={[styles.label, { color: colors.text }]}>Título *</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={docTitulo}
                            onChangeText={setDocTitulo}
                            placeholder="Ej: Reglamento Interno 2026"
                            placeholderTextColor={colors.subText}
                        />
                        <Text style={[styles.label, { color: colors.text }]}>Categoría</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                            {CATEGORIAS_DOC.map((cat) => (
                                <TouchableOpacity
                                    key={cat}
                                    style={[
                                        styles.filterPill,
                                        { backgroundColor: colors.inputBg, borderColor: colors.border },
                                        docCategoria === cat && { backgroundColor: colors.primary, borderColor: colors.primary },
                                    ]}
                                    onPress={() => setDocCategoria(cat)}
                                >
                                    <Text style={{ fontSize: 11, fontWeight: '800', color: docCategoria === cat ? '#FFFFFF' : colors.text }}>
                                        {cat}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <Text style={[styles.label, { color: colors.text }]}>Descripción (Opcional)</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={docDesc}
                            onChangeText={setDocDesc}
                            placeholder="Resumen corto del documento"
                            placeholderTextColor={colors.subText}
                        />
                        <TouchableOpacity
                            style={[styles.uploadDashed, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}
                            onPress={() => void seleccionarArchivoDocumento()}
                        >
                            <Feather name="file-plus" size={16} color={colors.primary} />
                            <Text style={{ fontSize: 12, fontWeight: '800', color: colors.primary }} numberOfLines={1}>
                                {docNombreArchivo ? `✓ ${docNombreArchivo}` : 'Seleccionar PDF o Imagen (Máx 10MB)'}
                            </Text>
                        </TouchableOpacity>
                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalDocVisible(false)}>
                                <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: colors.primary }]} disabled={guardandoDoc} onPress={() => void subirDocumento()}>
                                <Text style={styles.saveBtnTxt}>{guardandoDoc ? 'Subiendo...' : 'Publicar Documento'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL CONTACTO EMERGENCIA (ADMIN) */}
            <Modal visible={modalEmergVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setModalEmergVisible(false)}>
                <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: colors.text }]}>Contacto de Emergencia</Text>
                            <TouchableOpacity onPress={() => setModalEmergVisible(false)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>
                        <Text style={[styles.label, { color: colors.text }]}>Nombre o Entidad *</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={emergNombre}
                            onChangeText={setEmergNombre}
                            placeholder="Ej: Juan Pérez (Plomería)"
                            placeholderTextColor={colors.subText}
                        />
                        <Text style={[styles.label, { color: colors.text }]}>Servicio / Rol *</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={emergRol}
                            onChangeText={setEmergRol}
                            placeholder="Ej: Plomero, Electricista, Bomberos"
                            placeholderTextColor={colors.subText}
                        />
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.label, { color: colors.text }]}>Teléfono *</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={emergTel}
                                    onChangeText={setEmergTel}
                                    keyboardType="phone-pad"
                                    placeholder="809-000-0000"
                                    placeholderTextColor={colors.subText}
                                />
                            </View>
                            <View style={{ flex: 0.9 }}>
                                <Text style={[styles.label, { color: colors.text }]}>Horario</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={emergHorario}
                                    onChangeText={setEmergHorario}
                                    placeholder="24/7"
                                    placeholderTextColor={colors.subText}
                                />
                            </View>
                        </View>
                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalEmergVisible(false)}>
                                <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: colors.danger }]} disabled={guardandoEmerg} onPress={() => void guardarEmergencia()}>
                                <Text style={styles.saveBtnTxt}>{guardandoEmerg ? 'Guardando...' : 'Guardar Contacto'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* MODAL VIGILANTE SEGURIDAD (ADMIN) */}
            <Modal visible={modalVigVisible} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setModalVigVisible(false)}>
                <KeyboardAvoidingView style={[styles.modalBackdrop, { paddingBottom: bottomSafeModal }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                    <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                        <View style={styles.modalHeader}>
                            <Text style={[styles.modalTitle, { color: colors.text }]}>
                                {vigEditando ? 'Editar Vigilante' : 'Nueva Cuenta de Seguridad'}
                            </Text>
                            <TouchableOpacity onPress={() => setModalVigVisible(false)}>
                                <Feather name="x" size={20} color={colors.subText} />
                            </TouchableOpacity>
                        </View>
                        <Text style={[styles.label, { color: colors.text }]}>Nombre Completo *</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={vigNombre}
                            onChangeText={setVigNombre}
                            placeholder="Ej: Pedro Seguridad Nocturna"
                            placeholderTextColor={colors.subText}
                        />
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.label, { color: colors.text }]}>Usuario *</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={vigUser}
                                    onChangeText={setVigUser}
                                    autoCapitalize="none"
                                    placeholder="ej: garita1"
                                    placeholderTextColor={colors.subText}
                                />
                            </View>
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.label, { color: colors.text }]}>Teléfono</Text>
                                <TextInput
                                    style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                                    value={vigTel}
                                    onChangeText={setVigTel}
                                    keyboardType="phone-pad"
                                    placeholder="809-000-0000"
                                    placeholderTextColor={colors.subText}
                                />
                            </View>
                        </View>
                        <Text style={[styles.label, { color: colors.text }]}>
                            Contraseña {vigEditando ? '(Opcional)' : '*'}
                        </Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.text }]}
                            value={vigPass}
                            onChangeText={setVigPass}
                            secureTextEntry
                            autoCapitalize="none"
                            placeholder={vigEditando ? 'Vacío = mantener actual' : 'Clave de acceso'}
                            placeholderTextColor={colors.subText}
                        />
                        <View style={styles.modalFooter}>
                            <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: colors.inputBg }]} onPress={() => setModalVigVisible(false)}>
                                <Text style={{ fontWeight: '700', color: colors.subText }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.saveBtn, { backgroundColor: '#1E1B4B' }]} disabled={guardandoVig} onPress={() => void guardarVigilante()}>
                                <Text style={styles.saveBtnTxt}>{guardandoVig ? 'Guardando...' : 'Guardar Cuenta'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* VISOR IMAGEN PANTALLA COMPLETA */}
            <Modal visible={visorImagenUrl !== null} transparent animationType="fade" onRequestClose={() => setVisorImagenUrl(null)}>
                <View style={styles.lightbox}>
                    <TouchableOpacity style={styles.lightboxClose} onPress={() => setVisorImagenUrl(null)}>
                        <Feather name="x" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                    {visorImagenUrl && (
                        <Image source={{ uri: visorImagenUrl }} style={{ flex: 1, width: '100%' }} resizeMode="contain" />
                    )}
                </View>
            </Modal>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    content: { padding: 20, paddingBottom: 60, gap: 16 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    pageTitle: { fontSize: 22, fontWeight: '800' },
    pageSub: { fontSize: 13, marginTop: 2 },
    tabChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 20,
        borderWidth: 1,
    },
    tabChipTxt: { fontSize: 12, fontWeight: '800' },
    topActionBtn: {
        height: 46,
        borderRadius: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    topActionBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    emptyCard: { borderRadius: 16, padding: 32, borderWidth: 1, alignItems: 'center' },
    card: { borderRadius: 16, padding: 16, borderWidth: 1 },
    iconSquare: { width: 52, height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
    pinBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        marginTop: 8,
    },
    cardActions: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 12,
        paddingTop: 12,
        borderTopWidth: 1,
    },
    smallBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 10,
    },
    smallBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
    infoPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 12,
        borderRadius: 12,
    },
    voteOptionCard: { borderRadius: 12, borderWidth: 1.5, padding: 12 },
    barTrack: { height: 8, borderRadius: 5, overflow: 'hidden' },
    barFill: { height: '100%', borderRadius: 5 },
    nominalBox: { marginTop: 12, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12 },
    nominalRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomWidth: 1,
        gap: 8,
    },
    filterPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(15,23,42,0.7)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 18,
    },
    modalCard: { width: '100%', maxWidth: 460, borderRadius: 20, padding: 20, borderWidth: 1 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
    modalTitle: { fontSize: 17, fontWeight: '800' },
    label: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
    input: {
        height: 44,
        borderWidth: 1,
        borderRadius: 10,
        paddingHorizontal: 12,
        fontSize: 13,
        marginBottom: 12,
        outlineStyle: 'none',
    } as any,
    extBadge: {
        height: 44,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        justifyContent: 'center',
    },
    pdfPreviewBox: {
        borderRadius: 12,
        borderWidth: 1,
        padding: 12,
        marginBottom: 12,
    },
    uploadDashed: {
        borderWidth: 1,
        borderStyle: 'dashed',
        borderRadius: 10,
        paddingVertical: 12,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginBottom: 12,
    },
    switchRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 12,
        padding: 12,
        marginBottom: 12,
    },
    modalFooter: { flexDirection: 'row', gap: 10, marginTop: 6 },
    cancelBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    saveBtn: { flex: 1.5, paddingVertical: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    saveBtnTxt: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
    lightbox: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', padding: 24, justifyContent: 'center' },
    lightboxClose: {
        position: 'absolute',
        top: 44,
        right: 20,
        zIndex: 10,
        width: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: 'rgba(255,255,255,0.2)',
        alignItems: 'center',
        justifyContent: 'center',
    },
});

export default ComunidadModule;