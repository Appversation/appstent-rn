export interface AppstentDoc {
    id: string;
    name: string;
    lastModified?: Date;
    content?: string;
    isFolder: boolean;
    children?: AppstentDoc[];
}

function createDocumentId(): string {
    const { crypto } = globalThis as typeof globalThis & {
        crypto?: {
            randomUUID?: () => string;
            getRandomValues?: (bytes: Uint8Array) => Uint8Array;
        };
    };

    if (crypto?.randomUUID) {
        return crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);
    if (crypto?.getRandomValues) {
        crypto.getRandomValues(bytes);
    } else {
        // These IDs identify local documents. React Native may not provide Web Crypto.
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }

    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createAppstentDoc(name: string, lastModified?: Date, isFolder: boolean = false): AppstentDoc {
    return {
        id: createDocumentId(),
        name,
        lastModified,
        isFolder,
        content: '',
        children: isFolder ? [] : undefined
    };
}
