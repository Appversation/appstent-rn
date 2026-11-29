import { createContext } from 'react';
import type { ImageSourcePropType } from 'react-native';
import type { CustomContentDataProvider } from './CustomContentDataProvider';

/** Resolves a descriptor image name to a native image source or a Metro asset. */
export type ContentImageResolver = (
    source: string,
    sourceType: 'local' | 'system',
) => ImageSourcePropType | undefined;

interface ContentDataContextValue {
    dataProvider?: CustomContentDataProvider;
    resolveImageSource?: ContentImageResolver;
}

export const ContentDataContext = createContext<ContentDataContextValue>({});
