import { ColorValue } from 'react-native';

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
    static unitPointFromString(value: string): { x: number; y: number } | undefined {
        const point = unitPoints.get(value);
        return point && { ...point };
    }

    static colorFromString(colorString: string): ColorValue | undefined {
        if (colorString.startsWith('#')) {
            return colorString;
        }
        return undefined; // React Native handles named colors automatically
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
