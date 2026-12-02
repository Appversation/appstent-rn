import React, { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { findNodeHandle, requireNativeComponent, ScrollView, StyleSheet, UIManager } from 'react-native';

const PagerProgress = requireNativeComponent('RN3PagerProgress');
const PagerPage = requireNativeComponent('RN3PagerPage');

const Pager = forwardRef(function Pager({
  children, style, initialPage = 0, orientation, scrollEnabled, onPageSelected,
  onPageScroll, onPageScrollStateChanged,
}, ref) {
  const horizontal = orientation !== 'vertical';
  const progressView = useRef(null);
  const index = useRef(initialPage);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const extent = horizontal ? size.width : size.height;
  const pages = React.Children.toArray(children);
  const pageCount = pages.length;

  const select = useCallback((page, animated) => {
    const tag = findNodeHandle(progressView.current);
    if (tag == null || !extent || page < 0 || page >= pageCount) return;
    UIManager.dispatchViewManagerCommand(tag, UIManager.getViewManagerConfig('RN3PagerProgress').Commands.setPage,
      [page, animated]);
  }, [extent, pageCount]);

  useImperativeHandle(ref, () => ({
    // Animated.createAnimatedComponent attaches direct events to this host view.
    getScrollableNode: () => progressView.current,
    setPage: page => select(page, true),
    setPageWithoutAnimation: page => select(page, false),
  }), [select]);

  const emitState = pageScrollState => onPageScrollStateChanged?.({ nativeEvent: { pageScrollState } });
  return <PagerProgress ref={progressView} style={style} horizontal={horizontal} pageExtent={extent}
    pageCount={pageCount} onPageScroll={onPageScroll} onPageScrollStateChanged={onPageScrollStateChanged}>
    <ScrollView horizontal={horizontal} scrollEnabled={scrollEnabled}
      style={styles.scroll} showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
      scrollEventThrottle={16} onScrollBeginDrag={() => emitState('dragging')}
      onMomentumScrollBegin={() => emitState('settling')} onMomentumScrollEnd={() => emitState('idle')}
      onScrollEndDrag={() => emitState('idle')} onLayout={({ nativeEvent: { layout } }) => {
        setSize({ width: layout.width, height: layout.height });
      }}
      contentOffset={horizontal ? { x: initialPage * extent, y: 0 } : { x: 0, y: initialPage * extent }}
      onScroll={({ nativeEvent: { contentOffset } }) => {
        if (!extent || !pageCount) return;
        const distance = horizontal ? contentOffset.x : contentOffset.y;
        const page = Math.max(0, Math.min(pageCount - 1, Math.round(distance / extent)));
        if (index.current !== page) {
          index.current = page;
          onPageSelected?.({ nativeEvent: { position: page } });
        }
      }}>
      {pages.map(child => <PagerPage key={child.key} style={[styles.page, size]}
        inactive={child.props.accessibilityElementsHidden === true}>{child}</PagerPage>)}
    </ScrollView>
  </PagerProgress>;
});

const styles = StyleSheet.create({ scroll: { flex: 1 }, page: { flex: 0 } });
export default Pager;
