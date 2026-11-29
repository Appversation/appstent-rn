import React from 'react';
import { StyleSheet } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';

interface GradientViewProps {
    viewContent: ViewContent;
}

export const GradientView: React.FC<GradientViewProps> = ({ viewContent }) => {
    const colors = viewContent.get<Array<string>>('colors') || [];
    const startPoint = viewContent.get<string>('startPoint') || 'top';
    const endPoint = viewContent.get<string>('endPoint') || 'bottom';
    const content = viewContent.get<ViewDescriptor | ViewDescriptor[]>('content');

    if (colors.length === 0) {
        return null;
    }

    const start = ContentFormatUtil.unitPointFromString(startPoint) || { x: 0, y: 0 };
    const end = ContentFormatUtil.unitPointFromString(endPoint) || { x: 0, y: 1 };

    return (
        <LinearGradient
            colors={colors}
            start={start}
            end={end}
            style={styles.container}
        >
            {Array.isArray(content) ? content.map((child, index) => (
                <AppstentView key={descriptorKey(child, index)} viewContent={child} />
            )) : <AppstentView viewContent={content} />}
        </LinearGradient>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
});
