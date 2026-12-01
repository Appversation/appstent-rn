import { useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { ContentPreviewContext } from './ContentPreview';
import type { ViewContent } from '../ViewContent';

const eligible = new Set(['text', 'image', 'hStack', 'vStack', 'zStack']);
const options = new Set(['preset', 'durationMs', 'delayMs', 'direction', 'distance', 'easing']);
const easings = {
    linear: Easing.linear,
    easeIn: Easing.in(Easing.ease),
    easeOut: Easing.out(Easing.ease),
    easeInOut: Easing.inOut(Easing.ease),
};

function integer(value: unknown, fallback: number, min: number, max: number) {
    if (value === undefined) return fallback;
    return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined;
}

export function entranceMotion(content: ViewContent) {
    if (!eligible.has(content.type)) return undefined;
    const value = content.get<Record<string, unknown>>('motion');
    if (!value || typeof value !== 'object' || Object.keys(value).some(key => !options.has(key))) return undefined;
    const { preset, direction = 'bottom', easing = 'easeOut' } = value;
    const slide = preset === 'slideIn' || preset === 'fadeSlideIn';
    const fade = preset === 'fadeIn' || preset === 'fadeSlideIn';
    const scale = preset === 'scaleIn';
    if ((!slide && !fade && !scale) || (!slide && ('direction' in value || 'distance' in value))) return undefined;
    const duration = integer(value.durationMs, 250, 1, 10_000);
    const delay = integer(value.delayMs, 0, 0, 10_000);
    const distance = integer(value.distance, 12, 1, 256);
    if (duration === undefined || delay === undefined || distance === undefined ||
        (direction !== 'left' && direction !== 'right' && direction !== 'top' && direction !== 'bottom') ||
        typeof easing !== 'string' || !Object.prototype.hasOwnProperty.call(easings, easing)) return undefined;
    const offset = direction === 'left' || direction === 'top' ? -distance : distance;
    const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
    return {
        preset, fade, scale, slide, duration, delay, offset, axis,
        easing: easings[easing as keyof typeof easings], easingName: easing,
    } as const;
}

/** Until the system preference is known, defer starting motion. */
export function useReducedMotion(observe: boolean) {
    const [reduced, setReduced] = useState<boolean>();
    useEffect(() => {
        if (!observe) return;
        let active = true;
        let changed = false;
        const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
            changed = true;
            setReduced(value);
        });
        AccessibilityInfo.isReduceMotionEnabled().then(value => {
            if (active && !changed) setReduced(value);
        }).catch(() => {
            if (active && !changed) setReduced(true);
        });
        return () => {
            active = false;
            subscription.remove();
        };
    }, [observe]);
    return reduced;
}

export function useEntranceMotion(content: ViewContent) {
    const replay = useContext(ContentPreviewContext)?.motionReplay;
    const motion = entranceMotion(content);
    const { preset, fade, scale, slide, duration, delay, offset, axis, easing } = motion ?? {};
    const identity = content.nodeId ?? content.documentId ?? content.type;
    const progressRef = useRef<Animated.Value | null>(null);
    if (motion && !progressRef.current) progressRef.current = new Animated.Value(0);
    const progress = progressRef.current;
    const reduced = useReducedMotion(!!motion);
    const skipped = useRef<string | null>(null);
    const motionKey = motion && JSON.stringify([identity, preset, duration, delay, offset, axis, motion.easingName, replay]);

    useEffect(() => {
        if (!progress || !motionKey) return;
        if (reduced === true) skipped.current = motionKey;
        if (duration === undefined || skipped.current === motionKey) {
            progress.setValue(1);
            return;
        }
        progress.setValue(0);
        if (reduced === undefined) return;
        const animation = Animated.timing(progress, {
            toValue: 1, delay, duration, easing, useNativeDriver: true, isInteraction: false,
        });
        animation.start();
        return () => animation.stop();
    }, [motionKey, duration, delay, easing, reduced, progress]);

    if (!motion || !progress) return undefined;
    const displacement = progress.interpolate({ inputRange: [0, 1], outputRange: [offset ?? 0, 0] });
    const transform = scale
        ? [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) }]
        : slide ? (axis === 'x' ? [{ translateX: displacement }] : [{ translateY: displacement }]) : undefined;
    return { ...(fade && { opacity: progress }), ...(transform && { transform }) };
}
