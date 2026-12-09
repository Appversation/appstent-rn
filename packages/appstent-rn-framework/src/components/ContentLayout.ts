import { createContext } from 'react';
import type { DimensionValue, ViewStyle } from 'react-native';
import type { ViewContent } from '../ViewContent';
import { isDescriptor } from '../ViewDescriptor';
import { ContentFormatUtil } from '../utils/ContentFormatUtil';
import type { createContentStyle } from '../providers/ContentStyleContext';

export type Axis = 'width' | 'height';

interface LayoutProposal {
    mainAxis?: Axis;
    unboundedWidth?: boolean;
    unboundedHeight?: boolean;
    horizontalScrollHeight?: number;
    intrinsicRoot?: boolean;
    pageViewport?: boolean;
}

export const ContentLayoutContext = createContext<LayoutProposal>({ intrinsicRoot: true });
export const ContentFrameContext = createContext<{
    width?: DimensionValue;
    height?: DimensionValue;
    parentAxis?: Axis;
} | undefined>(undefined);

export const arrangements = new Map<string, ViewStyle['justifyContent']>([
    ['start', 'flex-start'], ['top', 'flex-start'], ['center', 'center'],
    ['end', 'flex-end'], ['bottom', 'flex-end'], ['spaceBetween', 'space-between'],
    ['spaceAround', 'space-around'], ['spaceEvenly', 'space-evenly'],
]);

export function alignmentPoint(alignment?: string) {
    return ContentFormatUtil.unitPointFromString(alignment ?? '') ?? { x: 0.5, y: 0.5 };
}

export function alignmentStyles(alignment?: string): ViewStyle {
    const { x, y } = alignmentPoint(alignment);
    const gravity = ['flex-start', 'center', 'flex-end'] as const;
    return { alignItems: gravity[x * 2], justifyContent: gravity[y * 2] };
}

export function contentFrame(
    content: ViewContent, style: ReturnType<typeof createContentStyle>, proposal: LayoutProposal,
): ViewStyle {
    const type = content.type;
    const stackAxis = type === 'hStack' ? 'width' : type === 'vStack' ? 'height' : undefined;
    const arranged = stackAxis && arrangements.has(content.get<string>('arrangement') ?? '');
    const scrollable = content.get('scrollable') === true;
    const children = (stackAxis && !scrollable) || type === 'zStack'
        ? content.getArray<unknown>('views').filter(isDescriptor) : [];
    const viewport = usesViewport(type, scrollable);
    const fill = content.get('fillModifier');
    const unframedPageVideo = type === 'video' && proposal.pageViewport &&
        ['width', 'height', 'idealWidth', 'idealHeight', 'percentWidth', 'percentHeight'].every(
            key => style.number(content.get(key)) === undefined,
        );
    const unboundedMainAxis = (proposal.mainAxis === 'width' && proposal.unboundedWidth) ||
        (proposal.mainAxis === 'height' && proposal.unboundedHeight);
    const frame: ViewStyle = { flexShrink: unboundedMainAxis ? 0 : 1 };
    for (const axis of ['width', 'height'] as const) {
        const width = axis === 'width';
        const suffix = width ? 'Width' : 'Height';
        const unbounded = width ? proposal.unboundedWidth : proposal.unboundedHeight;
        const number = (key: string) => style.number(content.get(key));
        const dimension = number(axis) ?? number('ideal' + suffix);
        const percent = number('percent' + suffix);
        const wantsFill = fill === 'fillMaxSize' || fill === 'fillMax' + suffix || content.get('fillMax' + suffix) === true;
        const fixed = content.get('fixed' + suffix) === true;
        const childUsesAvailable = children.some(child => {
            const read = (key: string) => content.getFromDescriptor(child, key);
            const childFill = read('fillModifier');
            if (stackAxis && (childFill === 'fillMaxSize' || childFill === 'fillMax' + suffix ||
                read('fillMax' + suffix) === true)) return true;
            const childType = read('type');
            return read('fixed' + suffix) !== true &&
                (usesViewport(childType, read('scrollable') === true) ||
                    (axis === stackAxis && childType === 'spacer')) &&
                [axis, 'ideal' + suffix, 'percent' + suffix].every(key => style.number(read(key)) === undefined);
        });
        const implicitFill = !fixed && (viewport || (arranged && stackAxis === axis) || childUsesAvailable ||
            unframedPageVideo ||
            ((type === 'image' || type === 'video') && width && number('height') === undefined &&
                number('idealHeight') === undefined && number('percentHeight') === undefined) ||
            (type === 'progressView' && width && content.get('progressType') !== 'circular') ||
            (type === 'divider' && axis === (proposal.mainAxis === 'width' ? 'height' : 'width')) ||
            type === 'gradientView');
        const relative = !unbounded && percent !== undefined;
        const useAvailable = !unbounded && (wantsFill || (implicitFill && dimension === undefined && !relative));
        const flexibleSpacer = type === 'spacer' && axis === proposal.mainAxis && dimension === undefined && !relative;

        if (!unbounded && (useAvailable || flexibleSpacer) && axis === proposal.mainAxis) {
            frame.flexGrow = 1;
        } else if (useAvailable) {
            frame[axis] = '100%';
        }
        if (!useAvailable) {
            frame[axis] = relative ? `${Math.max(0, percent) * 100}%`
                : dimension === undefined ? undefined : Math.max(0, dimension);
        }
        const minimum = number('min' + suffix);
        const maximum = number('max' + suffix);
        // A relative frame is outside the absolute frame. Its legacy bounds still
        // resolve through the same canonical keys as absolute bounds.
        if (minimum !== undefined) frame[width ? 'minWidth' : 'minHeight'] = Math.max(0, minimum);
        if (maximum !== undefined) frame[width ? 'maxWidth' : 'maxHeight'] = Math.max(0, minimum ?? 0, maximum);
        if (fixed && axis === proposal.mainAxis) frame.flexShrink = 0;
        if (type === 'spacer' && dimension === undefined && !relative && axis === proposal.mainAxis) {
            frame[width ? 'minWidth' : 'minHeight'] ??= Math.max(0, number('minLength') ?? 0);
        }
    }
    if (proposal.intrinsicRoot && frame.width == null) frame.alignSelf ??= 'flex-start';
    return frame;
}

function usesViewport(type: unknown, scrollable: boolean): boolean {
    return type === 'list' || type === 'grid' || type === 'navigationView' ||
        type === 'tabbedView' || type === 'webView' ||
        (scrollable && (type === 'hStack' || type === 'vStack'));
}
