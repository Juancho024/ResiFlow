import { Redirect } from 'expo-router';

export default function AdminComunidadRedirect() {
    //Como el backend envía la ruta /(propietario)/comunidad en las notificaciones de votaciones
    return <Redirect href="/(admin)/reportes?tab=PAQUETES" />;
}