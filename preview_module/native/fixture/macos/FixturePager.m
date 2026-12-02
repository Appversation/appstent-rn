#import <AppKit/AppKit.h>
#import <React/RCTBridge.h>
#import <React/RCTScrollView.h>
#import <React/RCTUIManager.h>
#import <React/RCTView.h>
#import <React/RCTViewManager.h>

@interface RN3PagerProgressView : RCTView
@property (nonatomic) BOOL horizontal;
@property (nonatomic) NSInteger pageCount;
@property (nonatomic) CGFloat pageExtent;
@property (nonatomic, copy) RCTDirectEventBlock onPageScroll;
@property (nonatomic, copy) RCTDirectEventBlock onPageScrollStateChanged;
- (void)selectPage:(NSInteger)page animated:(BOOL)animated;
@end

@interface RN3PagerPageView : RCTView
@property (nonatomic) BOOL inactive;
@end

@implementation RN3PagerPageView
- (NSArray *)accessibilityChildren
{
  return _inactive ? @[] : [super accessibilityChildren];
}
- (NSArray *)accessibilityChildrenInNavigationOrder
{
  return _inactive ? @[] : [super accessibilityChildrenInNavigationOrder];
}
@end

@interface RN3PagerPageManager : RCTViewManager
@end

@implementation RN3PagerPageManager
RCT_EXPORT_MODULE(RN3PagerPage)
RCT_EXPORT_VIEW_PROPERTY(inactive, BOOL)
- (NSView *)view { return [[RN3PagerPageView alloc] initWithFrame:NSZeroRect]; }
@end

static void RN3MeasureRotation(NSView *view, BOOL vertical, CGFloat *maximum)
{
  if (view.layer) {
    CATransform3D transform = view.layer.transform;
    *maximum = MAX(*maximum, fabs(vertical ? transform.m23 : transform.m13));
  }
  for (NSView *child in view.subviews) RN3MeasureRotation(child, vertical, maximum);
}

NSDictionary *RN3PagerRotationInView(NSView *view, BOOL vertical)
{
  if ([view isKindOfClass:RN3PagerProgressView.class]) {
    RN3PagerProgressView *pager = (RN3PagerProgressView *)view;
    if (pager.horizontal != vertical) {
      RCTScrollView *scroll = (RCTScrollView *)pager.reactSubviews.firstObject;
      NSRect visible = scroll.scrollView.documentVisibleRect;
      CGFloat extent = pager.pageExtent;
      if (extent > 0) {
        CGFloat rotation = 0;
        RN3MeasureRotation(scroll, vertical, &rotation);
        CGFloat progress = (vertical ? NSMinY(visible) : NSMinX(visible)) / extent;
        return @{@"progress": @(progress), @"rotation": @(rotation)};
      }
    }
  }
  for (NSView *child in view.subviews) {
    NSDictionary *result = RN3PagerRotationInView(child, vertical);
    if (result) return result;
  }
  return nil;
}

@implementation RN3PagerProgressView {
  __weak NSClipView *_clip;
  __weak NSScrollView *_scroll;
  NSTimer *_animation;
  NSTimer *_pendingSnap;
  id _scrollMonitor;
  BOOL _trackingGesture;
  NSPoint _gestureStart;
}

- (void)didUpdateReactSubviews
{
  [super didUpdateReactSubviews];
  RCTScrollView *scroll = (RCTScrollView *)self.reactSubviews.firstObject;
  NSClipView *clip = [scroll isKindOfClass:RCTScrollView.class] ? scroll.scrollView.contentView : nil;
  if (clip == _clip) return;
  [self stopAnimation];
  [self cancelGesture];
  [NSNotificationCenter.defaultCenter removeObserver:self];
  _clip = clip;
  _scroll = clip ? scroll.scrollView : nil;
  if (!clip) return;
  _scroll.horizontalScrollElasticity = NSScrollElasticityNone;
  _scroll.verticalScrollElasticity = NSScrollElasticityNone;
  clip.postsBoundsChangedNotifications = YES;
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(clipChanged:)
      name:NSViewBoundsDidChangeNotification object:clip];
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(liveScrollEnded:)
      name:NSScrollViewDidEndLiveScrollNotification object:_scroll];
}

- (void)clipChanged:(NSNotification *)notification
{
  // Scroll tracking can consume the remaining NSEvents inside AppKit. Once
  // tracking ends, defer the snap until the clip stops moving under momentum.
  if (_trackingGesture && _pendingSnap) [self scheduleSnapAfter:0.12];
  if (!_onPageScroll || _pageCount == 0 || _pageExtent <= 0) return;
  NSClipView *clip = notification.object;
  NSRect visible = clip.documentVisibleRect;
  CGFloat distance = _horizontal ? NSMinX(visible) : NSMinY(visible);
  CGFloat progress = MAX(0, MIN(_pageCount - 1, distance / _pageExtent));
  NSInteger position = floor(progress);
  // A direct view event reaches the native animation graph before JS delivery.
  _onPageScroll(@{@"position": @(position), @"offset": @(progress - position)});
}

- (void)stopAnimation
{
  if (!_animation) return;
  [_animation invalidate];
  _animation = nil;
  if (_onPageScrollStateChanged) _onPageScrollStateChanged(@{@"pageScrollState": @"idle"});
}

- (void)cancelGesture
{
  [_pendingSnap invalidate];
  _pendingSnap = nil;
  _trackingGesture = NO;
}

- (void)finishGesture
{
  NSRect visible = _clip.documentVisibleRect;
  CGFloat distance = _horizontal ? NSMinX(visible) : NSMinY(visible);
  CGFloat start = _horizontal ? _gestureStart.x : _gestureStart.y;
  [self cancelGesture];
  if (_pageExtent <= 0) return;
  NSInteger page = MAX(0, MIN(_pageCount - 1, lround(distance / _pageExtent)));
  if (fabs(distance - start) > 0.5) {
    [self selectPage:page animated:YES];
    [NSNotificationCenter.defaultCenter postNotificationName:@"RN3PagerTrackpadSnap" object:self
        userInfo:@{@"axis": _horizontal ? @"horizontal" : @"vertical", @"page": @(page),
                   @"releaseProgress": @(distance / _pageExtent)}];
  }
  if (!_animation && _onPageScrollStateChanged) _onPageScrollStateChanged(@{@"pageScrollState": @"idle"});
}

- (void)scheduleSnapAfter:(NSTimeInterval)delay
{
  [_pendingSnap invalidate];
  __weak RN3PagerProgressView *weakSelf = self;
  _pendingSnap = [NSTimer timerWithTimeInterval:delay repeats:NO block:^(__unused NSTimer *timer) {
    [weakSelf finishGesture];
  }];
  [NSRunLoop.mainRunLoop addTimer:_pendingSnap forMode:NSRunLoopCommonModes];
}

- (void)liveScrollEnded:(NSNotification *)notification
{
  if (_trackingGesture) [self scheduleSnapAfter:0.12];
}

- (void)observeScroll:(NSEvent *)event
{
  if (event.phase == NSEventPhaseBegan) {
    RCTScrollView *scroll = (RCTScrollView *)self.reactSubviews.firstObject;
    if (event.window != self.window || !event.hasPreciseScrollingDeltas || !scroll.scrollView.scrollEnabled) return;
    NSView *content = self.window.contentView;
    NSPoint point = [content.superview convertPoint:event.locationInWindow fromView:nil];
    NSView *hit = [content hitTest:point];
    if (![hit isDescendantOf:_scroll]) return;
    [self cancelGesture];
    [self stopAnimation];
    _gestureStart = _clip.documentVisibleRect.origin;
    _trackingGesture = YES;
    if (_onPageScrollStateChanged) _onPageScrollStateChanged(@{@"pageScrollState": @"dragging"});
  }
  if (!_trackingGesture) return;
  if (event.momentumPhase & (NSEventPhaseBegan | NSEventPhaseChanged)) {
    // Keep waiting for the end of the system's momentum stream. The fallback
    // also covers a stream that stops delivering events after focus changes.
    [self scheduleSnapAfter:0.16];
  } else if (event.momentumPhase == NSEventPhaseEnded) {
    [self scheduleSnapAfter:0];
  } else if (event.phase & (NSEventPhaseEnded | NSEventPhaseCancelled)) {
    [self scheduleSnapAfter:0.12];
  }
}

- (void)viewDidMoveToWindow
{
  [super viewDidMoveToWindow];
  if (_scrollMonitor) {
    [NSEvent removeMonitor:_scrollMonitor];
    _scrollMonitor = nil;
  }
  if (!self.window) {
    [self stopAnimation];
    [self cancelGesture];
    return;
  }
  __weak RN3PagerProgressView *weakSelf = self;
  _scrollMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskScrollWheel handler:^NSEvent *(NSEvent *event) {
    [weakSelf observeScroll:event];
    return event;
  }];
}

- (void)selectPage:(NSInteger)page animated:(BOOL)animated
{
  NSClipView *clip = _clip;
  if (!clip.documentView || page < 0 || page >= _pageCount || _pageExtent <= 0) return;
  [self cancelGesture];
  [self stopAnimation];
  NSPoint start = clip.documentVisibleRect.origin;
  NSPoint end = _horizontal ? NSMakePoint(page * _pageExtent, 0) : NSMakePoint(0, page * _pageExtent);
  if (!animated || NSEqualPoints(start, end) || NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion) {
    [clip.documentView scrollPoint:end];
    return;
  }

  if (_onPageScrollStateChanged) _onPageScrollStateChanged(@{@"pageScrollState": @"settling"});
  CFTimeInterval startTime = CACurrentMediaTime();
  __weak RN3PagerProgressView *weakSelf = self;
  __weak NSClipView *weakClip = clip;
  // macOS RN's scrollPoint animator jumps directly to the final offset. Move the
  // clip on the native run loop so the animation graph receives intermediate offsets.
  _animation = [NSTimer timerWithTimeInterval:1.0 / 60 repeats:YES block:^(NSTimer *timer) {
    RN3PagerProgressView *pager = weakSelf;
    NSView *document = weakClip.documentView;
    if (!pager || !document) { [timer invalidate]; return; }
    CGFloat time = MIN(1, (CACurrentMediaTime() - startTime) / 0.28);
    CGFloat progress = time * time * (3 - 2 * time);
    [document scrollPoint:NSMakePoint(start.x + (end.x - start.x) * progress,
                                     start.y + (end.y - start.y) * progress)];
    if (time >= 1) [pager stopAnimation];
  }];
  [NSRunLoop.mainRunLoop addTimer:_animation forMode:NSRunLoopCommonModes];
}

- (void)dealloc
{
  [_animation invalidate];
  [_pendingSnap invalidate];
  if (_scrollMonitor) [NSEvent removeMonitor:_scrollMonitor];
  [NSNotificationCenter.defaultCenter removeObserver:self];
}
@end

@interface RN3PagerProgressManager : RCTViewManager
@end

@implementation RN3PagerProgressManager
RCT_EXPORT_MODULE(RN3PagerProgress)
RCT_EXPORT_VIEW_PROPERTY(horizontal, BOOL)
RCT_EXPORT_VIEW_PROPERTY(pageCount, NSInteger)
RCT_EXPORT_VIEW_PROPERTY(pageExtent, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(onPageScroll, RCTDirectEventBlock)
RCT_EXPORT_VIEW_PROPERTY(onPageScrollStateChanged, RCTDirectEventBlock)
- (NSView *)view { return [[RN3PagerProgressView alloc] initWithFrame:NSZeroRect]; }

RCT_EXPORT_METHOD(setPage:(nonnull NSNumber *)tag page:(NSInteger)page animated:(BOOL)animated)
{
  [self.bridge.uiManager addUIBlock:^(__unused RCTUIManager *manager, NSDictionary<NSNumber *, NSView *> *views) {
    NSView *view = views[tag];
    if ([view isKindOfClass:RN3PagerProgressView.class]) {
      [(RN3PagerProgressView *)view selectPage:page animated:animated];
    }
  }];
}
@end
