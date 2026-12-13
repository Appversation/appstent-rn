import React, { useContext, useEffect, useMemo, useState } from 'react';
import { ViewContent } from '../ViewContent';
import { ContentScopeContext, DocumentProfileContext, useConfiguredContentRequest, useContentScope,
    useViewContentSnapshot, LocalizationContext } from '../useViewContent';
import type { ContentDocumentResolver, ViewDescriptor } from '../types/ViewContent';
import { isDescriptor } from '../ViewDescriptor';
import { Divider } from './views/Divider';
import { SpacerView } from './views/SpacerView';
import { TextView } from './views/TextView';
import { LinkView } from './views/LinkView';
import { ImageView } from './views/ImageView';
import { VideoView } from './views/VideoView';
import { WebContentView } from './views/WebContentView';
import { TabBarContentView } from './views/TabBarContentView';
import { NavigationContentView } from './views/NavigationContentView';
import { NavigationLinkContentView } from './views/NavigationLinkContentView';
import { ListContentView } from './views/ListContentView';
import { GridContentView } from './views/GridContentView';
import { StackContentView, StackDirection } from './views/StackContentView';
import { DisclosureGroupContentView } from './views/DisclosureGroupContentView';
import { MenuContentView } from './views/MenuContentView';
import { GradientView } from './views/GradientView';
import { IncludedView } from './views/IncludedView';
import { ProgressView } from './views/ProgressView';
import { ContentDataContext, type ContentImageResolver } from '../providers/ContentDataContext';
import type { CustomContentDataProvider } from '../providers/CustomContentDataProvider';
import { ContentStyleContext, createContentStyle, defaultContentStyle, type DesignTokenDocument }
    from '../providers/ContentStyleContext';
import { ContentPreviewContext, type ContentPreviewOptions } from './ContentPreview';
import { StyledContent } from './StyledContent';
import { ContentInteractionContext, contentInteraction, contentAccessibility, type ContentActionHandler }
    from '../providers/ContentInteractionContext';
import {
    CustomContent, CustomViewContext, inferredLabel, isContentVisible, nativeContentControls,
    type CustomContentViewProvider,
} from '../providers/CustomContentViewProvider';
import { useWindowDimensions } from 'react-native';

const structuralTypes = new Set(['hStack', 'vStack', 'zStack', 'list', 'grid', 'tabbedView', 'navigationView']);

export interface AppstentViewProps {
    viewContent: ViewContent | ViewDescriptor | null | undefined;
    customDataProvider?: CustomContentDataProvider;
    resolveImageSource?: ContentImageResolver;
    /** Explicit DTCG token document. Overrides environment tokens for this subtree. */
    designTokens?: DesignTokenDocument;
    /** Receives the authored name and payload. Takes precedence over tapHandler when supplied. */
    onAction?: ContentActionHandler;
    /** Legacy payload-only callback. */
    tapHandler?: (data: any) => void;
    customViewProvider?: CustomContentViewProvider;
    /** Resolve includes and authored routes in this subtree through the host. */
    resolveDocument?: ContentDocumentResolver;
    /** Presentation controls for an embedded Preview surface. */
    preview?: ContentPreviewOptions;
}

export const AppstentView: React.FC<AppstentViewProps> = ({
    viewContent: descriptor,
    customDataProvider,
    resolveImageSource,
    designTokens,
    tapHandler,
    onAction,
    customViewProvider: localCustomProvider,
    resolveDocument,
    preview,
}) => {
    const inheritedProfile = useContext(DocumentProfileContext);
    const inheritedLocalization = useContext(LocalizationContext);
    const viewContent = useMemo(
        () => descriptor instanceof ViewContent ? descriptor : ViewContent.fromDescriptor(descriptor, inheritedProfile, inheritedLocalization),
        [descriptor, inheritedProfile, inheritedLocalization]
    );
    const profile = viewContent.documentProfile ?? inheritedProfile;
    const localization = viewContent.localization ?? inheritedLocalization;
    const { hasContent } = useViewContentSnapshot(viewContent);
    const inheritedPreview = useContext(ContentPreviewContext);
    const documentVersions = preview?.documentVersions;
    const hostScope = useMemo(() => resolveDocument
        ? { resolveDocument, documentVersions, request: undefined, documentIds: [] } : undefined,
        [resolveDocument, documentVersions]);
    const scope = useContentScope(viewContent, hostScope);
    const inheritedStyle = useContext(ContentStyleContext);
    const configuredRequest = useConfiguredContentRequest(!scope && !inheritedStyle && !designTokens);
    const request = scope ? scope.request : configuredRequest;
    const objectTypeStr = viewContent.type;
    const tokenRequest = hasContent && objectTypeStr && !inheritedStyle && !designTokens &&
        request?.automaticallyLoadDesignTokens ? request : undefined;
    const [loaded, setLoaded] = useState<{
        request: NonNullable<typeof tokenRequest>;
        tokens: DesignTokenDocument | null;
    }>();

    useEffect(() => {
        if (!tokenRequest) return;
        let active = true;
        tokenRequest.loadDesignTokens().then(tokens => {
            if (active) setLoaded({ request: tokenRequest, tokens });
        }, () => {
            // Content remains usable if the optional token request fails.
        });
        return () => { active = false; };
    }, [tokenRequest]);

    const tokens = designTokens ?? (loaded?.request === tokenRequest ? loaded?.tokens : null);
    const style = useMemo(() => tokens ? createContentStyle(tokens) : inheritedStyle ?? defaultContentStyle,
        [tokens, inheritedStyle]);
    const inheritedData = useContext(ContentDataContext);
    const contentData = useMemo(() => !customDataProvider && !resolveImageSource ? inheritedData : ({
        dataProvider: customDataProvider ?? inheritedData.dataProvider,
        resolveImageSource: resolveImageSource ?? inheritedData.resolveImageSource,
    }), [customDataProvider, resolveImageSource, inheritedData]);
    const parentInteraction = useContext(ContentInteractionContext);
    const handler = onAction ?? (tapHandler ? (_: string, data: unknown) => tapHandler(data) : undefined);
    const interaction = contentInteraction(viewContent, parentInteraction, handler);
    const inheritedCustomProvider = useContext(CustomViewContext);
    const provider = localCustomProvider ?? inheritedCustomProvider;
    const dimensions = useWindowDimensions();
    if (!hasContent || !objectTypeStr || !isContentVisible(viewContent, contentData.dataProvider, provider, dimensions)) {
        return null;
    }

    if (objectTypeStr === 'included') {
        return (
            <ContentPreviewContext.Provider value={preview ?? inheritedPreview}>
                <LocalizationContext.Provider value={localization}>
                    <DocumentProfileContext.Provider value={profile}>
                        <ContentDataContext.Provider value={contentData}>
                            <ContentScopeContext.Provider value={scope}>
                                <ContentStyleContext.Provider value={style}>
                                    <CustomViewContext.Provider value={provider}>
                                        <IncludedView viewContent={viewContent} onAction={onAction} tapHandler={tapHandler} />
                                    </CustomViewContext.Provider>
                                </ContentStyleContext.Provider>
                            </ContentScopeContext.Provider>
                        </ContentDataContext.Provider>
                    </DocumentProfileContext.Provider>
                </LocalizationContext.Provider>
            </ContentPreviewContext.Provider>
        );
    }

    const renderView = () => {
        switch (objectTypeStr) {
            case 'divider':
                return <Divider />;
            case 'spacer':
                return <SpacerView />;
            case 'text':
                return <TextView viewContent={viewContent} />;
            case 'link':
                return <LinkView viewContent={viewContent} />;
            case 'image':
                return <ImageView viewContent={viewContent} />;
            case 'video':
                return <VideoView viewContent={viewContent} />;
            case 'webView':
                return <WebContentView viewContent={viewContent} />;
            case 'tabbedView':
                return <TabBarContentView viewContent={viewContent} />;
            case 'navigationView':
                return <NavigationContentView viewContent={viewContent} />;
            case 'navigationLink':
                return <NavigationLinkContentView viewContent={viewContent} />;
            case 'list':
                return <ListContentView viewContent={viewContent} />;
            case 'grid':
                return <GridContentView viewContent={viewContent} />;
            case 'hStack':
                return <StackContentView
                    viewContent={viewContent}
                    direction={StackDirection.X}
                />;
            case 'vStack':
                return <StackContentView
                    viewContent={viewContent}
                    direction={StackDirection.Y}
                />;
            case 'zStack':
                return <StackContentView
                    viewContent={viewContent}
                    direction={StackDirection.Z}
                />;
            case 'disclosureGroup':
                return <DisclosureGroupContentView viewContent={viewContent} />;
            case 'menu':
                return <MenuContentView viewContent={viewContent} />;
            case 'custom':
                return <CustomContent viewContent={viewContent} />;
            case 'gradientView':
                return <GradientView viewContent={viewContent} />;
            case 'progressView':
                return <ProgressView viewContent={viewContent} />;
            default:
                return null;
        }
    };

    const view = renderView();
    if (!view) {
        return null;
    }

    const nativeControl = nativeContentControls.has(objectTypeStr);
    const onPress = !nativeControl && interaction.ownAction ? interaction.activate : undefined;
    const accessibility = contentAccessibility(viewContent, interaction.enabled,
        !nativeControl && viewContent.get<string>('tapHandlerName') ? 'button' : undefined);
    const independentAccessibility = !nativeControl && accessibility.accessible === true &&
        (structuralTypes.has(objectTypeStr) || isDescriptor(viewContent.get('overlayView')));
    if (independentAccessibility && !accessibility.accessibilityLabel) {
        accessibility.accessibilityLabel = inferredLabel([viewContent], contentData.dataProvider, provider, dimensions);
    }
    return (
        <ContentPreviewContext.Provider value={preview ?? inheritedPreview}>
            <LocalizationContext.Provider value={localization}>
                <DocumentProfileContext.Provider value={profile}>
                    <ContentDataContext.Provider value={contentData}>
                        <ContentScopeContext.Provider value={scope}>
                            <ContentStyleContext.Provider value={style}>
                                <CustomViewContext.Provider value={provider}>
                                    <ContentInteractionContext.Provider value={interaction}>
                                        <StyledContent
                                            content={viewContent}
                                            onPress={onPress}
                                            accessibility={nativeControl && !accessibility.accessibilityElementsHidden ? {} : accessibility}
                                            independentAccessibility={independentAccessibility}
                                            enabled={interaction.enabled}
                                            renderOverlay={overlay => <AppstentView viewContent={overlay} />}
                                        >
                                            {view}
                                        </StyledContent>
                                    </ContentInteractionContext.Provider>
                                </CustomViewContext.Provider>
                            </ContentStyleContext.Provider>
                        </ContentScopeContext.Provider>
                    </ContentDataContext.Provider>
                </DocumentProfileContext.Provider>
            </LocalizationContext.Provider>
        </ContentPreviewContext.Provider>
    );
};

export { setCustomViewProvider, setCustomVisibilityProvider } from '../providers/CustomContentViewProvider';
export type { CustomViewProvider, CustomVisibilityProvider } from '../providers/CustomContentViewProvider';
