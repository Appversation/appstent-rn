#import "APPreviewSurface.h"
#import <React/RCTEventEmitter.h>
#import <React/RCTView.h>
#import <React/RCTViewManager.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>

@interface APPreviewSurface ()
- (NSDictionary *)message;
- (BOOL)acceptsControlForRevision:(NSString *)revision;
- (void)receive:(NSDictionary *)event;
- (void)resolve:(NSDictionary *)request promise:(RCTPromiseResolveBlock)promise;
- (void)cancel:(NSNumber *)requestID revision:(NSString *)revision;
@end

@interface AppstentPreviewBridge : RCTEventEmitter
- (void)publish:(APPreviewSurface *)surface;
@end

static NSMapTable<NSString *, APPreviewSurface *> *Surfaces;
static __weak AppstentPreviewBridge *Runtime;

static void OnMain(dispatch_block_t block) {
  if (NSThread.isMainThread) block();
  else dispatch_async(dispatch_get_main_queue(), block);
}

@implementation AppstentPreviewBridge {
  BOOL _observing;
}

RCT_EXPORT_MODULE()
+ (BOOL)requiresMainQueueSetup { return NO; }
- (NSArray<NSString *> *)supportedEvents { return @[@"appstentPreviewSnapshot"]; }
- (void)startObserving { OnMain(^{ Runtime = self; self->_observing = YES; }); }
- (void)stopObserving { OnMain(^{ self->_observing = NO; }); }
- (void)publish:(APPreviewSurface *)surface {
  if (_observing) [self sendEventWithName:@"appstentPreviewSnapshot" body:[surface message]];
}

RCT_EXPORT_METHOD(getSnapshot:(NSString *)surfaceID resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject) {
  OnMain(^{ resolve([[Surfaces objectForKey:surfaceID] message]); });
}

RCT_EXPORT_METHOD(emitEvent:(NSDictionary *)event) {
  OnMain(^{ [[Surfaces objectForKey:event[@"surfaceId"]] receive:event]; });
}

RCT_EXPORT_METHOD(resolveDocument:(NSString *)surfaceID revision:(NSString *)revision requestId:(nonnull NSNumber *)requestID
                  identifier:(NSString *)identifier kind:(NSString *)kind resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject) {
  OnMain(^{
    APPreviewSurface *surface = [Surfaces objectForKey:surfaceID];
    if (!surface) { resolve(nil); return; }
    [surface resolve:@{@"surfaceId": surfaceID, @"revision": revision, @"requestId": requestID,
                       @"identifier": identifier, @"kind": kind} promise:resolve];
  });
}

RCT_EXPORT_METHOD(cancelDocument:(NSString *)surfaceID revision:(NSString *)revision requestId:(nonnull NSNumber *)requestID) {
  OnMain(^{ [[Surfaces objectForKey:surfaceID] cancel:requestID revision:revision]; });
}
@end

@interface APPreviewPending : NSObject
@property (nonatomic, copy) RCTPromiseResolveBlock promise;
@property (nonatomic, copy) NSString *identifier;
@end
@implementation APPreviewPending
@end

@interface APPreviewMedia : NSObject
@property (nonatomic, weak) CALayer *layer;
@property (nonatomic, copy) APPreviewMediaFrame frame;
@end
@implementation APPreviewMedia
@end

UIImage *APPreviewImageFromPixelBuffer(CVPixelBufferRef pixelBuffer) {
  static CIContext *context;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ context = [CIContext context]; });
  CIImage *source = [CIImage imageWithCVPixelBuffer:pixelBuffer];
  CGImageRef cgImage = [context createCGImage:source fromRect:source.extent];
  if (!cgImage) return nil;
  UIImage *image = [UIImage imageWithCGImage:cgImage];
  CGImageRelease(cgImage);
  return image;
}

@interface APPreviewPlayerFrames : NSObject
@property (nonatomic, weak) AVPlayerItem *item;
@property (nonatomic, strong) AVPlayerItemVideoOutput *output;
@property (nonatomic, strong) UIImage *lastFrame;
- (UIImage *)frameForPlayerLayer:(AVPlayerLayer *)layer;
@end

@implementation APPreviewPlayerFrames
- (UIImage *)frameForPlayerLayer:(AVPlayerLayer *)layer {
  AVPlayerItem *item = layer.player.currentItem;
  if (item != _item || !_output) {
    if (_output) [_item removeOutput:_output];
    _item = item;
    _output = nil;
    _lastFrame = nil;
    if (item) {
      _output = [[AVPlayerItemVideoOutput alloc] initWithPixelBufferAttributes:
          @{(id)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)}];
      [item addOutput:_output];
    }
  }
  if (!_output || !layer.readyForDisplay) return nil;
  CMTime time = [_output itemTimeForHostTime:CACurrentMediaTime()];
  CVPixelBufferRef pixels = CMTIME_IS_NUMERIC(time)
      ? [_output copyPixelBufferForItemTime:time itemTimeForDisplay:NULL] : NULL;
  // During startup and loop seeks the host-time mapping can lead the queued frame.
  CMTime current = item.currentTime;
  if (!pixels && CMTIME_IS_NUMERIC(current) && CMTimeCompare(time, current) != 0) {
    pixels = [_output copyPixelBufferForItemTime:current itemTimeForDisplay:NULL];
  }
  if (pixels) {
    _lastFrame = APPreviewImageFromPixelBuffer(pixels);
    CVPixelBufferRelease(pixels);
  }
  return _lastFrame;
}
- (void)dealloc { if (_output) [_item removeOutput:_output]; }
@end

@implementation APPreviewSurface {
  NSString *_surfaceID;
  UIView *_contentView;
  APPreviewDocumentResolver _resolver;
  APPreviewEventHandler _event;
  NSMutableDictionary<NSNumber *, APPreviewPending *> *_pending;
  NSMutableArray<APPreviewMedia *> *_media;
  NSMapTable<AVPlayerLayer *, APPreviewPlayerFrames *> *_players;
  NSUInteger _mediaGeneration;
  NSString *_json;
  NSString *_revision;
  BOOL _livePreview;
  NSString *_selectedPath;
  NSMutableDictionary<NSString *, NSNumber *> *_invalidations;
  NSUInteger _motionReplay;
  NSUInteger _sequence;
  NSUInteger _snapshotGeneration;
  NSUInteger _attachmentEpoch;
  BOOL _laidOut;
  BOOL _reported;
  CADisplayLink *_displayLink;
  NSUInteger _ticks;
}

- (instancetype)initWithSurfaceID:(NSString *)surfaceID contentView:(UIView *)contentView
                         resolver:(APPreviewDocumentResolver)resolver event:(APPreviewEventHandler)event {
  if ((self = [super initWithFrame:CGRectZero])) {
    if (!Surfaces) Surfaces = [NSMapTable strongToWeakObjectsMapTable];
    NSAssert(![Surfaces objectForKey:surfaceID], @"Preview surface IDs must be unique");
    _surfaceID = [surfaceID copy];
    _contentView = contentView;
    _resolver = [resolver copy];
    _event = [event copy];
    _pending = [NSMutableDictionary dictionary];
    _invalidations = [NSMutableDictionary dictionary];
    _media = [NSMutableArray array];
    _players = [NSMapTable weakToStrongObjectsMapTable];
    [Surfaces setObject:self forKey:_surfaceID];
    [self addSubview:_contentView];
  }
  return self;
}

static NSString *Encode(NSDictionary *document) {
  if (!document || ![NSJSONSerialization isValidJSONObject:document]) return nil;
  NSData *data = [NSJSONSerialization dataWithJSONObject:document options:0 error:NULL];
  return data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
}

- (void)setSnapshot:(NSDictionary *)snapshot {
  if ([Surfaces objectForKey:_surfaceID] != self) return;
  NSString *next = snapshot[@"revision"];
  NSAssert(!snapshot || ([next isKindOfClass:NSString.class] && next.length && ![next isEqual:_revision]),
           @"A Preview snapshot needs a fresh revision");
  NSString *json = Encode(snapshot);
  if (snapshot && !json) return;
  [self cancelRequests];
  [self stopFrame];
  [_media removeAllObjects];
  [_players removeAllObjects];
  _mediaGeneration++;
  _json = json;
  _revision = [next copy];
  _livePreview = [snapshot[@"interactionMode"] isEqual:@"livePreview"];
  _selectedPath = nil;
  [_invalidations removeAllObjects];
  _motionReplay = 0;
  _snapshotGeneration++;
  _sequence++;
  _laidOut = _reported = NO;
  [Runtime publish:self];
}

- (BOOL)acceptsControlForRevision:(NSString *)revision {
  return NSThread.isMainThread && [Surfaces objectForKey:_surfaceID] == self && [_revision isEqual:revision];
}

- (BOOL)setSelectedPath:(NSString *)path revision:(NSString *)revision {
  if (![self acceptsControlForRevision:revision] || !_livePreview || (path && !path.length)) return NO;
  _selectedPath = [path copy];
  _sequence++;
  [Runtime publish:self];
  return YES;
}

- (BOOL)invalidateDocument:(NSString *)identifier revision:(NSString *)revision {
  if (![self acceptsControlForRevision:revision] ||
      ![identifier stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) return NO;
  _invalidations[identifier] = @([_invalidations[identifier] unsignedIntegerValue] + 1);
  _sequence++;
  [Runtime publish:self];
  for (NSNumber *requestID in _pending.allKeys) {
    if ([_pending[requestID].identifier isEqual:identifier]) [self cancel:requestID revision:revision];
  }
  return YES;
}

- (BOOL)replayMotionForRevision:(NSString *)revision {
  if (![self acceptsControlForRevision:revision] || !_livePreview) return NO;
  _motionReplay++;
  _sequence++;
  [Runtime publish:self];
  return YES;
}

- (NSDictionary *)message {
  return @{@"surfaceId": _surfaceID, @"sequence": @(_sequence), @"json": _json ?: (id)NSNull.null,
           @"controls": @{@"selectedPath": _selectedPath ?: (id)NSNull.null,
                          @"invalidations": [_invalidations copy], @"motionReplay": @(_motionReplay)}};
}

- (void)receive:(NSDictionary *)event {
  NSString *type = event[@"type"];
  if (![type isEqual:@"runtimeReady"] && ![_revision isEqual:event[@"revision"]]) return;
  if ([type isEqual:@"layoutReady"]) { _laidOut = YES; [self scheduleFrame]; }
  _event(event);
}

- (void)resolve:(NSDictionary *)request promise:(RCTPromiseResolveBlock)promise {
  NSNumber *key = request[@"requestId"];
  if (![_revision isEqual:request[@"revision"]] || _pending[key]) { promise(nil); return; }
  APPreviewPending *work = [APPreviewPending new];
  work.promise = promise;
  work.identifier = request[@"identifier"];
  _pending[key] = work;
  __weak APPreviewSurface *weakSelf = self;
  _resolver(request, ^(NSDictionary *document) {
    OnMain(^{
      APPreviewSurface *surface = weakSelf;
      if (surface && surface->_pending[key] == work) {
        [surface->_pending removeObjectForKey:key];
        work.promise(Encode(document));
      }
    });
  });
}

- (void)cancel:(NSNumber *)requestID revision:(NSString *)revision {
  if (![_revision isEqual:revision]) return;
  APPreviewPending *work = _pending[requestID];
  [_pending removeObjectForKey:requestID];
  if (work) work.promise(nil);
}

- (void)cancelRequests {
  NSArray<APPreviewPending *> *requests = _pending.allValues;
  [_pending removeAllObjects];
  for (APPreviewPending *work in requests) work.promise(nil);
}

- (void)layoutSubviews {
  [super layoutSubviews];
  _contentView.frame = self.bounds;
  [self scheduleFrame];
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  _attachmentEpoch++;
  _reported = NO;
  [self stopFrame];
  [self scheduleFrame];
}

- (BOOL)hasAttachedLayout {
  return _laidOut && self.window && _contentView.window == self.window &&
      !self.hidden && !_contentView.hidden && !self.window.hidden && !CGRectIsEmpty(_contentView.bounds);
}

- (void)scheduleFrame {
  if (_displayLink || _reported || ![self hasAttachedLayout]) return;
  _displayLink = [CADisplayLink displayLinkWithTarget:self selector:@selector(displayTick:)];
  [_displayLink addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
}

- (void)displayTick:(CADisplayLink *)link {
  if (![self hasAttachedLayout]) { [self stopFrame]; return; }
  if (++_ticks < 2) return;
  [self stopFrame];
  _reported = YES;
  [self mediaInContent:_contentView.layer];
  _event(@{@"type": @"frameReady", @"surfaceId": _surfaceID, @"revision": _revision});
}

- (void)stopFrame { [_displayLink invalidate]; _displayLink = nil; _ticks = 0; }

- (CGRect)visibleCaptureBounds {
  CGRect crop = CGRectIntersection(self.bounds, [self convertRect:self.window.bounds fromView:self.window]);
  for (UIView *ancestor = self; ancestor; ancestor = ancestor.superview) {
    if (ancestor.hidden || ancestor.alpha <= 0) return CGRectNull;
    if (ancestor.clipsToBounds && ancestor != self) {
      crop = CGRectIntersection(crop, [self convertRect:ancestor.bounds fromView:ancestor]);
    }
  }
  return crop;
}

- (BOOL)ownsMediaLayer:(CALayer *)layer {
  if (layer == self.layer) return NO;
  for (CALayer *parent = layer.superlayer; parent; parent = parent.superlayer) {
    if (parent == self.layer) return YES;
  }
  return NO;
}

- (BOOL)registerMediaLayer:(CALayer *)layer revision:(NSString *)revision frame:(APPreviewMediaFrame)frame {
  if (!NSThread.isMainThread || ![_revision isEqual:revision] || [Surfaces objectForKey:_surfaceID] != self ||
      ![self ownsMediaLayer:layer]) return NO;
  _mediaGeneration++;
  for (APPreviewMedia *media in _media) {
    if (media.layer == layer) { media.frame = frame; return YES; }
  }
  APPreviewMedia *media = [APPreviewMedia new];
  media.layer = layer;
  media.frame = frame;
  [_media addObject:media];
  return YES;
}

// The RN presentation is keyed by revision, so its player layers belong to the committed layout.
- (NSArray<APPreviewMedia *> *)mediaInContent:(CALayer *)layer {
  if (layer.hidden || layer.opacity <= 0) return @[];
  NSMutableArray<APPreviewMedia *> *found = [NSMutableArray array];
  if ([layer isKindOfClass:AVPlayerLayer.class]) {
    for (APPreviewMedia *entry in _media) if (entry.layer == layer) return @[];
    AVPlayerLayer *player = (AVPlayerLayer *)layer;
    APPreviewPlayerFrames *frames = [_players objectForKey:player];
    if (!frames) {
      frames = [APPreviewPlayerFrames new];
      [_players setObject:frames forKey:player];
      [frames frameForPlayerLayer:player];
    }
    APPreviewMedia *media = [APPreviewMedia new];
    media.layer = player;
    media.frame = ^UIImage *{ return [frames frameForPlayerLayer:player]; };
    [found addObject:media];
    return found;
  }
  for (CALayer *child in layer.sublayers) [found addObjectsFromArray:[self mediaInContent:child]];
  return found;
}

- (UIImage *)captureRevision:(NSString *)revision {
  if (!NSThread.isMainThread || !_reported || ![_revision isEqual:revision] || ![self hasAttachedLayout]) return nil;
  CGRect crop = [self visibleCaptureBounds];
  if (CGRectIsEmpty(crop)) return nil;
  NSUInteger generation = _snapshotGeneration;
  NSUInteger attachment = _attachmentEpoch;
  NSUInteger registration = _mediaGeneration;
  NSArray<APPreviewMedia *> *media = [_media arrayByAddingObjectsFromArray:[self mediaInContent:_contentView.layer]];
  NSMutableArray<CALayer *> *layers = [NSMutableArray array];
  NSMutableArray<CALayer *> *frames = [NSMutableArray array];
  for (APPreviewMedia *entry in media) {
    CALayer *layer = entry.layer;
    if (![self ownsMediaLayer:layer]) return nil;
    CGRect visible = CGRectIntersection(crop, [self.layer convertRect:layer.bounds fromLayer:layer]);
    for (CALayer *ancestor = layer; ancestor != self.layer && !CGRectIsEmpty(visible); ancestor = ancestor.superlayer) {
      if (ancestor.hidden || ancestor.opacity <= 0) { visible = CGRectNull; break; }
      if (ancestor.masksToBounds) {
        visible = CGRectIntersection(visible, [self.layer convertRect:ancestor.bounds fromLayer:ancestor]);
      }
    }
    if (CGRectIsEmpty(visible)) continue;
    UIImage *frame = entry.frame();
    if (!frame.CGImage || generation != _snapshotGeneration || attachment != _attachmentEpoch ||
        registration != _mediaGeneration || ![self hasAttachedLayout]) {
      return nil;
    }
    CALayer *copy = [CALayer layer];
    copy.bounds = layer.bounds;
    copy.position = layer.position;
    copy.anchorPoint = layer.anchorPoint;
    copy.transform = layer.transform;
    copy.zPosition = layer.zPosition;
    copy.cornerRadius = layer.cornerRadius;
    copy.maskedCorners = layer.maskedCorners;
    copy.masksToBounds = YES;
    copy.opacity = layer.opacity;
    copy.contents = (__bridge id)frame.CGImage;
    copy.contentsGravity = layer.contentsGravity;
    AVLayerVideoGravity gravity = nil;
    if ([layer isKindOfClass:AVPlayerLayer.class]) gravity = ((AVPlayerLayer *)layer).videoGravity;
    if ([layer isKindOfClass:AVCaptureVideoPreviewLayer.class]) gravity = ((AVCaptureVideoPreviewLayer *)layer).videoGravity;
    if ([layer isKindOfClass:AVSampleBufferDisplayLayer.class]) gravity = ((AVSampleBufferDisplayLayer *)layer).videoGravity;
    if ([gravity isEqual:AVLayerVideoGravityResizeAspect]) copy.contentsGravity = kCAGravityResizeAspect;
    if ([gravity isEqual:AVLayerVideoGravityResizeAspectFill]) copy.contentsGravity = kCAGravityResizeAspectFill;
    if ([gravity isEqual:AVLayerVideoGravityResize]) copy.contentsGravity = kCAGravityResize;
    [layers addObject:layer];
    [frames addObject:copy];
  }

  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat preferredFormat];
  format.scale = self.window.screen.scale;
  format.preferredRange = UIGraphicsImageRendererFormatRangeStandard;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:crop.size format:format];
  __block BOOL drewView = NO;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [layers enumerateObjectsUsingBlock:^(CALayer *layer, NSUInteger index, BOOL *stop) {
    [layer.superlayer insertSublayer:frames[index] above:layer];
  }];
  UIImage *image = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
    CGContextTranslateCTM(context.CGContext, -crop.origin.x, -crop.origin.y);
    if (frames.count) {
      // Physical AV render layers may omit their subtree in UIKit's window snapshot.
      // Paint the normal layer tree with adjacent pixel-backed copies in the original draw order.
      [self.layer renderInContext:context.CGContext];
      drewView = YES;
    } else {
      drewView = [self drawViewHierarchyInRect:self.bounds afterScreenUpdates:YES];
    }
  }];
  for (CALayer *frame in frames) [frame removeFromSuperlayer];
  [CATransaction commit];
  if (!drewView || generation != _snapshotGeneration || attachment != _attachmentEpoch ||
      registration != _mediaGeneration || !_reported ||
      ![self hasAttachedLayout] || !CGRectEqualToRect(crop, [self visibleCaptureBounds])) return nil;
  return image;
}

- (void)close {
  if ([Surfaces objectForKey:_surfaceID] != self) return;
  [Surfaces removeObjectForKey:_surfaceID];
  self.customViewProvider = nil;
  [self cancelRequests];
  [self stopFrame];
  _laidOut = NO;
  [_media removeAllObjects];
  [_players removeAllObjects];
  _mediaGeneration++;
}
@end


@interface APPreviewNativeContent : RCTView
@property (nonatomic, copy) NSDictionary *preview;
@end

@implementation APPreviewNativeContent {
  UIViewController *_host;
}

- (void)setPreview:(NSDictionary *)preview {
  if ([_preview isEqualToDictionary:preview]) return;
  _preview = [preview copy];
  [self detachContent];
  [self attachContent];
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  if (self.window) [self attachContent];
  else [self detachContent];
}

- (void)didMoveToSuperview {
  [super didMoveToSuperview];
  if (self.window) [self attachContent];
  else [self detachContent];
}

- (void)attachContent {
  if (!self.window) return;
  NSString *surfaceID = _preview[@"surfaceId"];
  NSString *revision = _preview[@"revision"];
  NSString *name = _preview[@"name"];
  if (![surfaceID isKindOfClass:NSString.class] || ![revision isKindOfClass:NSString.class] ||
      ![name isKindOfClass:NSString.class]) return;

  APPreviewSurface *surface = [Surfaces objectForKey:surfaceID];
  if (!surface || ![self isDescendantOfView:surface] || ![surface acceptsControlForRevision:revision]) {
    [self detachContent];
    return;
  }
  // A React Native screen can insert a controller between this slot and the Preview surface.
  UIViewController *parent = [self reactViewController];
  if (_host && _host.parentViewController == parent) return;
  [self detachContent];
  APPreviewCustomViewProvider provider = surface.customViewProvider;
  if (!parent || ![self isDescendantOfView:parent.viewIfLoaded] || !provider) return;
  _host = provider(name);
  if (!_host) return;
  [parent addChildViewController:_host];
  _host.view.frame = self.bounds;
  _host.view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
  [self addSubview:_host.view];
  [_host didMoveToParentViewController:parent];
}

- (void)detachContent {
  [_host willMoveToParentViewController:nil];
  [_host.view removeFromSuperview];
  [_host removeFromParentViewController];
  _host = nil;
}
@end

@interface APPreviewNativeContentManager : RCTViewManager
@end

@implementation APPreviewNativeContentManager
RCT_EXPORT_MODULE(APPreviewNativeContent)
RCT_EXPORT_VIEW_PROPERTY(preview, NSDictionary)
- (UIView *)view { return [APPreviewNativeContent new]; }
@end
