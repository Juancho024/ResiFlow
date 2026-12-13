import { Redirect } from 'expo-router';

export default function PropietarioComunidadRedirect() {
    //Como el backend envía la ruta /(propietario)/comunidad en las notificaciones de votaciones
    return <Redirect href="/(propietario)/avisos-reportes?tab=VOTACIONES" />;
}