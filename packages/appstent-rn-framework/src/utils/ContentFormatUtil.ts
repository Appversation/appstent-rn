import { processColor } from 'react-native';

const unitPoints = new Map([
    ['topLeading', { x: 0, y: 0 }],
    ['top', { x: 0.5, y: 0 }],
    ['topTrailing', { x: 1, y: 0 }],
    ['leading', { x: 0, y: 0.5 }],
    ['center', { x: 0.5, y: 0.5 }],
    ['trailing', { x: 1, y: 0.5 }],
    ['bottomLeading', { x: 0, y: 1 }],
    ['bottom', { x: 0.5, y: 1 }],
    ['bottomTrailing', { x: 1, y: 1 }],
    ['zero', { x: 0, y: 0 }],
]);

export class ContentFormatUtil {
    static literalNumber(value: unknown): number | undefined {
        return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    }

    static unitPointFromString(value: string): { x: number; y: number } | undefined {
        const point = unitPoints.get(value);
        return point && { ...point };
    }

    static colorFromString(colorString: unknown): string | undefined {
        if (typeof colorString !== 'string') return undefined;
        // ViewContent uses #AARRGGBB. React Native expects #RRGGBBAA.
        const color = /^#[0-9a-f]{8}$/i.test(colorString)
            ? '#' + colorString.slice(3) + colorString.slice(1, 3)
            : colorString;
        return processColor(color) == null ? undefined : color;
    }

    static alignmentFromString(alignmentString: string): 'flex-start' | 'center' | 'flex-end' | undefined {
        switch (alignmentString) {
            case 'topLeading':
            case 'leading':
                return 'flex-start';
            case 'center':
                return 'center';
            case 'topTrailing':
            case 'trailing':
                return 'flex-end';
            default:
                return undefined;
        }
    }

    static verticalAlignmentFromString(alignmentString: string): 'flex-start' | 'center' | 'flex-end' {
        switch (alignmentString) {
            case 'top':
                return 'flex-start';
            case 'center':
                return 'center';
            case 'bottom':
                return 'flex-end';
            default:
                return 'center';
        }
    }

    static horizontalAlignmentFromString(alignmentString: string): 'flex-start' | 'center' | 'flex-end' {
        switch (alignmentString) {
            case 'leading':
                return 'flex-start';
            case 'center':
                return 'center';
            case 'trailing':
                return 'flex-end';
            default:
                return 'flex-start';
        }
    }
}
