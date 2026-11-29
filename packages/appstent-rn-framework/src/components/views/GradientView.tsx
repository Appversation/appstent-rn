import React from 'react';
import { StyleSheet, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { useContentStyle } from '../../providers/ContentStyleContext';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';

interface GradientViewProps {
    viewContent: ViewContent;
}

export const GradientView: React.FC<GradientViewProps> = ({ viewContent }) => {
    const style = useContentStyle();
    const colors = viewContent.getArray<unknown>('colors')
        .map(style.color)
        .filter((color): color is string => color !== undefined);
    const content = viewContent.get<ViewDescriptor | ViewDescriptor[]>('content');

    if (colors.length === 0 || (viewContent.get('gradientType') ?? 'linear') !== 'linear') {
        return null;
    }

    const start = ContentFormatUtil.unitPointFromString(viewContent.get<string>('startPoint') ?? 'leading')
        ?? { x: 0, y: 0.5 };
    const end = ContentFormatUtil.unitPointFromString(viewContent.get<string>('endPoint') ?? 'trailing')
        ?? { x: 1, y: 0.5 };
    const children = Array.isArray(content) ? content.map((child, index) => (
        <AppstentView key={descriptorKey(child, index)} viewContent={child} />
    )) : content && <AppstentView viewContent={content} />;

    if (colors.length === 1) {
        return <View style={[styles.container, { backgroundColor: colors[0] }]}>{children}</View>;
    }

    return (
        <LinearGradient
            colors={colors}
            start={start}
            end={end}
            style={styles.container}
        >
            {children}
        </LinearGradient>
    );
};

const styles = StyleSheet.create({
    container: {
        alignSelf: 'stretch',
        flexGrow: 1,
        flexShrink: 1,
    },
});
