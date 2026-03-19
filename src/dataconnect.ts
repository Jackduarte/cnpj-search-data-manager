import { initializeApp } from 'firebase/app';
import { getDataConnect } from 'firebase/data-connect'; // Ajustado para o pacote padrão
// @ts-ignore
import firebaseConfig from '../firebase-applet-config.json';

const firebaseApp = initializeApp(firebaseConfig);

export const dc = getDataConnect(firebaseApp, {
  serviceId: 'gen-lang-client-0927009051-service', // O nome correto é serviceId
  location: 'us-east4',
  connectorId: 'default', // O nome correto é connectorId
});
