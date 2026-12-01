import React, { useMemo } from 'react';
import { ViewContent } from '../../ViewContent';
import { ContentScopeContext, useContentScope, useScopedViewContent, useViewContentSnapshot } from '../../useViewContent';
import { previewPath } from '../ContentPreview';
import { AppstentView } from '../AppstentView';

type IncludedViewProps = Omit<React.ComponentProps<typeof AppstentView>, 'viewContent'> & {
    viewContent: ViewContent;
};

export const IncludedView: React.FC<IncludedViewProps> = ({ viewContent, ...renderProps }) => {
    const wrapperSnapshot = useViewContentSnapshot(viewContent);
    const parent = useContentScope(viewContent);
    const source = viewContent.get<unknown>('source');
    const embedded = viewContent.get<unknown>('includedContent');
    const inlineContent = useMemo(() => {
        if (embedded == null) return null;
        return embedded instanceof ViewContent ? embedded : ViewContent.fromDescriptor(embedded, viewContent.documentProfile);
    }, [embedded, viewContent.documentProfile]);
    const canLoad = !inlineContent && typeof source === 'string' && source.trim().length > 0 &&
        !parent?.documentIds.includes(source);
    const { viewContent: loaded, scope: loadedScope } = useScopedViewContent(canLoad ? source : null, parent, 'include', previewPath(viewContent));
    const resolved = inlineContent ?? loaded;
    const resolvedSnapshot = useViewContentSnapshot(resolved);
    const inlineScope = useContentScope(inlineContent, parent);
    const scope = inlineContent ? inlineScope : loadedScope;
    const merged = useMemo(
        () => wrapperSnapshot.hasContent && resolvedSnapshot.hasContent
            ? resolved?.withIncludeOverrides(viewContent)
            : null,
        [resolved, resolvedSnapshot, viewContent, wrapperSnapshot],
    );

    return merged ? (
        <ContentScopeContext.Provider value={scope}>
            <AppstentView viewContent={merged} {...renderProps} />
        </ContentScopeContext.Provider>
    ) : null;
};
