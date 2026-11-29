import React from 'react';
import { ViewContent } from '../../ViewContent';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';

interface IncludedViewProps {
    viewContent: ViewContent;
}

export const IncludedView: React.FC<IncludedViewProps> = ({ viewContent }) => {
    const includedContent = viewContent.get<ViewContent | ViewDescriptor>('includedContent');
    return <AppstentView viewContent={includedContent} />;
};
