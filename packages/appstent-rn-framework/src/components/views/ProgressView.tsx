import React, { useContext, useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ViewContent } from '../../ViewContent';
import { ContentDataContext } from '../../providers/ContentDataContext';
import { ContentAppearanceContext, useContentStyle } from '../../providers/ContentStyleContext';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';

const defaultTint = '#0A84FF';
const trackColor = '#80808040';
const diameter = 24;
const strokeWidth = 3;
const center = diameter / 2;
const radius = center - strokeWidth / 2;
const circumference = 2 * Math.PI * radius;

export function ProgressView({ viewContent }: { viewContent: ViewContent }) {
    const { dataProvider } = useContext(ContentDataContext);
    const style = useContentStyle();
    const appearance = useContext(ContentAppearanceContext);
    const progressField = viewContent.get<string>('dynamicProgress');
    const valueLabelField = viewContent.get<string>('dynamicValueLabel');
    const dynamicValue = progressField ? dataProvider?.stringForFieldName(progressField)?.trim() : undefined;
    const progress = (dynamicValue ? ContentFormatUtil.literalNumber(Number(dynamicValue)) : undefined)
        ?? ContentFormatUtil.literalNumber(viewContent.get('progress')) ?? 0;
    const total = ContentFormatUtil.literalNumber(viewContent.get('total')) ?? 100;
    const fraction = total > 0 ? Math.min(1, Math.max(0, progress / total)) : undefined;

    const label = viewContent.get<string>('label');
    const currentValueLabel = (valueLabelField ? dataProvider?.stringForFieldName(valueLabelField) : undefined)
        ?? viewContent.get<string>('currentValueLabel');
    const labelsHidden = viewContent.get<boolean>('labelsHidden');
    const tint = style.color(viewContent.get('progressTintColor')) ?? defaultTint;
    const labelColor = style.color(viewContent.get('labelColor')) ?? appearance.foregroundColor;
    const valueLabelColor = style.color(viewContent.get('valueLabelColor')) ?? appearance.foregroundColor;
    const circular = viewContent.get('progressType') === 'circular';

    return (
        <View style={styles.container}>
            {!labelsHidden && !!label && <Text style={{ color: labelColor, fontSize: appearance.fontSize }}>{label}</Text>}
            <View
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={label}
                accessibilityState={{ busy: fraction === undefined }}
                accessibilityValue={fraction === undefined
                    ? { text: currentValueLabel }
                    : { min: 0, max: 100, now: Math.round(fraction * 100), text: currentValueLabel }}
                style={circular ? styles.circular : styles.linear}
            >
                {circular
                    ? <CircularProgress fraction={fraction} tint={tint} />
                    : fraction === undefined
                        ? <IndeterminateBar tint={tint} />
                        : <View style={{ width: `${fraction * 100}%`, height: '100%', backgroundColor: tint }} />}
            </View>
            {!labelsHidden && !!currentValueLabel && (
                <Text style={[styles.valueLabel, { color: valueLabelColor, fontSize: appearance.fontSize }]}>{currentValueLabel}</Text>
            )}
        </View>
    );
}

function CircularProgress({ fraction, tint }: { fraction?: number; tint: string }) {
    if (fraction === undefined) return <ActivityIndicator color={tint} />;
    return (
        <Svg width={diameter} height={diameter}>
            <Circle cx={center} cy={center} r={radius} stroke={trackColor} strokeWidth={strokeWidth} fill="none" />
            {fraction > 0 && <Circle
                cx={center} cy={center} r={radius}
                stroke={tint}
                strokeWidth={strokeWidth}
                fill="none"
                strokeDasharray={[circumference, circumference]}
                strokeDashoffset={circumference * (1 - fraction)}
                rotation={-90}
                originX={center}
                originY={center}
            />}
        </Svg>
    );
}

function IndeterminateBar({ tint }: { tint: string }) {
    const offset = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        const animation = Animated.loop(Animated.timing(offset, {
            toValue: 1,
            duration: 1100,
            easing: Easing.linear,
            useNativeDriver: false,
            isInteraction: false,
        }));
        animation.start();
        return () => animation.stop();
    }, [offset]);
    const left = offset.interpolate({ inputRange: [0, 1], outputRange: ['-35%', '100%'] });
    return <Animated.View style={{ left, width: '35%', height: '100%', backgroundColor: tint }} />;
}

const styles = StyleSheet.create({
    container: { gap: 4, alignSelf: 'stretch' },
    circular: { alignSelf: 'flex-start' },
    linear: { height: 4, backgroundColor: trackColor, borderRadius: 2, overflow: 'hidden' },
    valueLabel: { textAlign: 'center' },
});
