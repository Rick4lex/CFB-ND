import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { Transaction, Account } from './types';
import type { ClientLite, MastersBundleResponse } from './api/types';

// Archivo de definición de tipos para Branding
export interface BrandingElement {
  id: string; // Identificador único (ej: 'logo', 'color1')
  type: 'image' | 'color' | 'typography';
  label: string; // Título legible
  name?: string; // Espejo compatible con GAS BrandingMeta
  data: {
    url?: string; // Para imágenes (URL o Data URL comprimida)
    objectFit?: 'cover' | 'contain'; // Ajuste de encuadre para imágenes
    objectPosition?: 'center' | 'top' | 'bottom' | 'left' | 'right';
    color1?: string; // Hex principal
    color2?: string; // Hex secundario (opcional)
    style?: 'solid' | 'central-circle' | 'diagonal'; // Patrón de color
    fontFamily?: string; // Para tipografía principal
    secondaryFontFamily?: string; // Para tipografía secundaria
    text?: string; // Texto de muestra opcional
    textColor?: string; // Color de texto para tipografía (opcional)
    bgColor?: string; // Color de fondo para tipografía (opcional)
  };
}

export interface MoodboardLayoutConfig {
  aspectRatio: '1:1' | '16:9' | '9:16';
  gap: number;
  borderRadius: number;
  bgColor: string;
  activeLayoutId: string;
  roundColors: boolean;
}

export interface MoodboardProposal {
  id: string;
  name: string;
  updatedAt: string;
  elements: BrandingElement[];
  config: MoodboardLayoutConfig;
  pilaTheme?: Record<string, unknown>;
}

interface CacheEntry<T> {
  key: string;
  updatedAt: number;
  data: T;
}

interface CFBNDSchema extends DBSchema {
  transactions: {
    key: string;
    value: Transaction;
    indexes: { 'by-date': number; 'by-account': string };
  };
  accounts: {
    key: string;
    value: Account;
  };
  api_cache: {
    key: string;
    value: CacheEntry<unknown>;
  };
}

let dbPromise: Promise<IDBPDatabase<CFBNDSchema>> | null = null;

export const initDB = () => {
  if (!dbPromise) {
    dbPromise = openDB<CFBNDSchema>('cfbnd-finance-db', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('transactions')) {
          const txStore = db.createObjectStore('transactions', { keyPath: 'id' });
          txStore.createIndex('by-date', 'date');
          txStore.createIndex('by-account', 'sourceAccountId');
        }
        if (!db.objectStoreNames.contains('accounts')) {
          db.createObjectStore('accounts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('api_cache')) {
          db.createObjectStore('api_cache', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
};

/**
 * Guarda una entrada de caché no sensible (catálogos maestros o índice ligero de clientes) en IndexedDB.
 */
export const setApiCache = async <T>(key: string, data: T): Promise<void> => {
  try {
    const db = await initDB();
    await db.put('api_cache', { key, updatedAt: Date.now(), data });
  } catch (err) {
    console.warn('No se pudo escribir en IndexedDB cache:', err);
  }
};

export const getApiCache = async <T>(key: string, maxAgeMs = 1000 * 60 * 30): Promise<T | null> => {
  try {
    const db = await initDB();
    const entry = await db.get('api_cache', key);
    if (!entry) return null;
    if (Date.now() - entry.updatedAt > maxAgeMs) return null;
    return entry.data as T;
  } catch {
    return null;
  }
};

export const clearApiCache = async (): Promise<void> => {
  try {
    const db = await initDB();
    await db.clear('api_cache');
  } catch {
    // Ignorar
  }
};

export const saveMastersCache = (bundle: MastersBundleResponse) => setApiCache('masters_bundle', bundle);
export const loadMastersCache = () => getApiCache<MastersBundleResponse>('masters_bundle', 1000 * 60 * 60);
export const saveClientsLiteCache = (items: ClientLite[]) => setApiCache('clients_lite', items);
export const loadClientsLiteCache = () => getApiCache<ClientLite[]>('clients_lite', 1000 * 60 * 15);

/**
 * Registra una transacción y actualiza el saldo de la cuenta simultáneamente
 * utilizando una transacción atómica `readwrite` en IndexedDB.
 */
export const saveTransactionWithAccountBalance = async (
  newTx: Transaction,
  accountToUpdate: Account
) => {
  const db = await initDB();
  const tx = db.transaction(['transactions', 'accounts'], 'readwrite');

  try {
    const txStore = tx.objectStore('transactions');
    const accStore = tx.objectStore('accounts');

    await txStore.put(newTx);
    await accStore.put(accountToUpdate);

    await tx.done;
    return true;
  } catch (error) {
    console.error('Atomic transaction failed in IndexedDB: ', error);
    tx.abort();
    throw error;
  }
};
