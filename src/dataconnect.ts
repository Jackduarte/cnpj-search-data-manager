import { initializeApp } from 'firebase/app';
import { getDataConnect } from '@firebase/data-connect';
// @ts-ignore
import firebaseConfig from '../firebase-applet-config.json';

const firebaseApp = initializeApp(firebaseConfig);

export const dc = getDataConnect(firebaseApp, {
  service: 'gen-lang-client-0927009051-service',
  location: 'us-east4',
  connector: 'default',
});
