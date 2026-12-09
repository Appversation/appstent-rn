#import "FixtureRuntime.h"
#import <React/RCTBridge.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTRootView.h>
#import <WebKit/WebKit.h>

extern NSDictionary *RN3PagerRotationInView(NSView *view, BOOL vertical);

@interface RN3Surface : NSObject
@property (nonatomic, weak) RCTRootView *view;
@property (nonatomic, copy) NSString *revision;
@property (nonatomic, copy) NSDictionary *fixture;
@property (nonatomic, copy) NSString *json;
@property (nonatomic, copy) NSDictionary *controls;
@property (nonatomic) NSInteger sequence;
@property (nonatomic) BOOL runtimeReady;
@property (nonatomic) BOOL layoutReady;
@property (nonatomic) NSSize viewport;
@property (nonatomic, strong) NSMutableDictionary<NSArray *, RCTPromiseResolveBlock> *pending;
@end

@implementation RN3Surface
@end

@interface RN3PreviewBridge : RCTEventEmitter
@property (nonatomic, strong) NSMutableDictionary<NSString *, RN3Surface *> *surfaces;
@property (nonatomic, copy) void (^onEvent)(NSDictionary *);
- (void)publish:(NSString *)surfaceID;
- (void)retire:(NSString *)surfaceID;
@end

@implementation RN3PreviewBridge {
  BOOL _observing;
}

RCT_EXPORT_MODULE(AppstentPreviewBridge)
+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[@"appstentPreviewSnapshot"]; }
- (void)startObserving { _observing = YES; }
- (void)stopObserving { _observing = NO; }

- (NSDictionary *)message:(NSString *)surfaceID
{
  RN3Surface *surface = self.surfaces[surfaceID];
  if (!surface.runtimeReady || !surface.json) return nil;
  return @{@"surfaceId": surfaceID, @"json": surface.json,
           @"sequence": @(surface.sequence), @"controls": surface.controls};
}

- (void)publish:(NSString *)surfaceID
{
  NSDictionary *message = [self message:surfaceID];
  if (_observing && message) [self sendEventWithName:@"appstentPreviewSnapshot" body:message];
}

RCT_EXPORT_METHOD(getSnapshot:(NSString *)surfaceID resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  resolve([self message:surfaceID]);
}

RCT_EXPORT_METHOD(emitEvent:(NSDictionary *)event)
{
  NSString *surfaceID = event[@"surfaceId"];
  RN3Surface *surface = self.surfaces[surfaceID];
  if (!surface) return;

  NSString *type = event[@"type"];
  if ([type isEqualToString:@"runtimeReady"]) {
    surface.runtimeReady = [event[@"bridgeVersion"] isEqual:@1] &&
        [event[@"sdkVersion"] isEqual:@"0.0.10"] && [event[@"profiles"] containsObject:@"ios"];
    [self publish:surfaceID];
  } else if (![event[@"revision"] isEqual:surface.revision]) {
    return;
  } else if ([type isEqualToString:@"layoutReady"]) {
    surface.layoutReady = fabs([event[@"width"] doubleValue] - surface.viewport.width) < 0.5 &&
        fabs([event[@"height"] doubleValue] - surface.viewport.height) < 0.5;
    if (!surface.layoutReady) return;
  } else if (surface.fixture && [type isEqualToString:@"previewSelection"]) {
    NSMutableDictionary *controls = [surface.controls mutableCopy];
    controls[@"selectedPath"] = event[@"path"];
    surface.controls = controls;
    surface.sequence++;
    [self publish:surfaceID];
  }
  if (self.onEvent) self.onEvent(event);
}

RCT_EXPORT_METHOD(resolveDocument:(NSString *)surfaceID revision:(NSString *)revision
                  requestId:(nonnull NSNumber *)requestID identifier:(NSString *)identifier
                  kind:(NSString *)kind resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  RN3Surface *surface = self.surfaces[surfaceID];
  if (surface && !surface.fixture && [surface.revision isEqual:revision]) {
    surface.pending[@[revision, requestID]] = [resolve copy];
    [NSNotificationCenter.defaultCenter postNotificationName:@"AppstentRNDocumentRequest" object:nil
        userInfo:@{@"surfaceId": surfaceID, @"revision": revision, @"requestId": requestID,
                   @"identifier": identifier, @"kind": kind}];
    return;
  }
  NSDictionary *resources = [kind isEqual:@"include"] ? surface.fixture[@"includes"]
      : [kind isEqual:@"route"] ? surface.fixture[@"routes"] : nil;
  NSDictionary *document = [revision isEqual:surface.revision] ? resources[identifier] : nil;
  NSData *data = document ? [NSJSONSerialization dataWithJSONObject:document options:0 error:NULL] : nil;
  if (!data) { resolve(nil); return; }
  NSArray *key = @[revision, requestID];
  surface.pending[key] = [resolve copy];
  NSDictionary *fields = @{@"surfaceId": surfaceID, @"revision": revision, @"requestId": requestID,
                            @"identifier": identifier, @"kind": kind};
  [self signal:@"documentRequested" fields:fields];
  double delay = MAX(0.015, [surface.fixture[@"includeDelay"] doubleValue]);
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(delay * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    RCTPromiseResolveBlock pending = surface.pending[key];
    if (!pending || self.surfaces[surfaceID] != surface || ![surface.revision isEqual:revision]) {
      [self signal:@"documentReplyDropped" fields:fields];
      return;
    }
    [surface.pending removeObjectForKey:key];
    [self signal:@"documentResolved" fields:fields];
    pending([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding]);
  });
}

RCT_EXPORT_METHOD(cancelDocument:(NSString *)surfaceID revision:(NSString *)revision
                  requestId:(nonnull NSNumber *)requestID)
{
  [self cancelKey:@[revision, requestID] surface:surfaceID cause:@"abort"];
}
- (void)retire:(NSString *)surfaceID
{
  for (NSArray *key in self.surfaces[surfaceID].pending.allKeys) {
    [self cancelKey:key surface:surfaceID cause:@"revisionChanged"];
  }
}
- (void)cancelKey:(NSArray *)key surface:(NSString *)surfaceID cause:(NSString *)cause
{
  RN3Surface *surface = self.surfaces[surfaceID];
  RCTPromiseResolveBlock pending = surface.pending[key];
  if (!pending) return;
  [surface.pending removeObjectForKey:key];
  [self signal:@"documentCancelled" fields:@{@"surfaceId": surfaceID,
      @"revision": key[0], @"requestId": key[1], @"cause": cause}];
  pending(nil);
}
- (void)signal:(NSString *)type fields:(NSDictionary *)fields
{
  if (!self.onEvent) return;
  NSMutableDictionary *event = [fields mutableCopy];
  event[@"type"] = type;
  self.onEvent(event);
}
@end

@implementation FixtureRuntime {
  RCTBridge *_bridge;
  RN3PreviewBridge *_transport;
  NSDictionary *_documents;
  NSInteger _clickEventNumber;
}

- (instancetype)initWithBundleURL:(NSURL *)bundleURL
{
  if ((self = [super init])) {
    NSURL *fixtureURL = [[NSBundle bundleForClass:self.class] URLForResource:@"documents" withExtension:@"json"];
    NSData *fixtureData = fixtureURL ? [NSData dataWithContentsOfURL:fixtureURL] : nil;
    if (fixtureData) _documents = [NSJSONSerialization JSONObjectWithData:fixtureData options:0 error:NULL];
    _transport = [RN3PreviewBridge new];
    _transport.surfaces = [NSMutableDictionary new];
    RN3PreviewBridge *transport = _transport;
    _bridge = [[RCTBridge alloc] initWithBundleURL:bundleURL moduleProvider:^NSArray *{
      return @[transport];
    } launchOptions:nil];
  }
  return self;
}

+ (instancetype)sharedAuthorRuntime
{
  static FixtureRuntime *runtime;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSURL *bundle = [[NSBundle bundleForClass:self] URLForResource:@"main" withExtension:@"jsbundle"];
    if (!bundle) return;
    runtime = [[self alloc] initWithBundleURL:bundle];
    runtime.onEvent = ^(NSDictionary *event) {
      [NSNotificationCenter.defaultCenter postNotificationName:@"AppstentRNPreviewEvent" object:nil userInfo:event];
    };
  });
  return runtime;
}

- (void)updateAuthorSurface:(NSDictionary *)update
{
  NSString *surfaceID = update[@"surfaceId"];
  RN3Surface *surface = _transport.surfaces[surfaceID];
  NSDictionary *snapshot = update[@"snapshot"];
  if (!surface || !snapshot) return;
  BOOL newRevision = ![surface.revision isEqual:snapshot[@"revision"]];
  if (newRevision) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:snapshot options:0 error:NULL];
    if (!data) return;
    [_transport retire:surfaceID];
    surface.revision = snapshot[@"revision"];
    surface.json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    surface.viewport = NSMakeSize([snapshot[@"viewport"][@"width"] doubleValue],
                                  [snapshot[@"viewport"][@"height"] doubleValue]);
    surface.layoutReady = NO;
  }
  NSDictionary *controls = update[@"controls"] ?: @{};
  if (!newRevision && [surface.controls isEqual:controls]) return;
  surface.controls = controls;
  surface.sequence++;
  [_transport publish:surfaceID];
}

- (void)replyToAuthorDocument:(NSDictionary *)reply
{
  RN3Surface *surface = _transport.surfaces[reply[@"surfaceId"]];
  if (![surface.revision isEqual:reply[@"revision"]]) return;
  NSArray *key = @[reply[@"revision"], reply[@"requestId"]];
  RCTPromiseResolveBlock resolve = surface.pending[key];
  if (!resolve) return;
  [surface.pending removeObjectForKey:key];
  resolve(reply[@"json"]);
}

- (void)captureAuthorSurface:(NSDictionary *)request completion:(void (^)(NSBitmapImageRep *))completion
{
  __block BOOL completed = NO;
  void (^finish)(NSBitmapImageRep *) = ^(NSBitmapImageRep *bitmap) {
    if (completed) return;
    completed = YES;
    completion(bitmap);
  };
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
    finish(nil);
  });
  [self captureCompositeOnSurface:request[@"surfaceId"] revision:request[@"revision"] completion:finish];
}

- (void)closeAuthorSurface:(NSString *)surfaceID
{
  [_transport retire:surfaceID];
  [_transport.surfaces removeObjectForKey:surfaceID];
}

- (void)setOnEvent:(void (^)(NSDictionary<NSString *, id> *))onEvent { _transport.onEvent = onEvent; }
- (void (^)(NSDictionary<NSString *, id> *))onEvent { return _transport.onEvent; }

- (NSView *)makeSurfaceWithID:(NSString *)surfaceID
{
  RN3Surface *surface = [RN3Surface new];
  surface.pending = [NSMutableDictionary new];
  _transport.surfaces[surfaceID] = surface;
  [self showRevision:[surfaceID stringByAppendingString:@"-r1"] onSurface:surfaceID];
  RCTRootView *view = [[RCTRootView alloc] initWithBridge:_bridge moduleName:@"AppstentPreview"
                                      initialProperties:@{@"surfaceId": surfaceID,
                                                          @"systemImageScheme": @"appstent-symbol"}];
  surface.view = view;
  return view;
}

- (void)showRevision:(NSString *)revision onSurface:(NSString *)surfaceID
{
  RN3Surface *surface = _transport.surfaces[surfaceID];
  NSDictionary *fixture = _documents[surfaceID][revision];
  if ([revision isEqual:@"left-pending"] && [surfaceID isEqual:@"left"]) {
    NSMutableDictionary *slow = [_documents[@"left"][@"left-r1"] mutableCopy];
    slow[@"includeDelay"] = @1.5;
    fixture = slow;
  }
  if (!surface || !fixture || [surface.revision isEqual:revision]) return;
  NSDictionary *snapshot = @{@"bridgeVersion": @1, @"revision": revision, @"profile": @"ios",
      @"viewport": @{@"width": @402, @"height": @874}, @"document": fixture[@"document"],
      @"designTokens": fixture[@"designTokens"], @"allowedActions": @[@"inspect"],
      @"interactionMode": @"livePreview"};
  NSData *data = [NSJSONSerialization dataWithJSONObject:snapshot options:0 error:NULL];
  if (!data) return;
  [_transport retire:surfaceID];
  surface.fixture = fixture;
  surface.viewport = NSMakeSize(402, 874);
  surface.revision = revision;
  surface.json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  surface.controls = @{};
  surface.layoutReady = NO;
  surface.sequence++;
  [_transport publish:surfaceID];
}

- (NSBitmapImageRep *)captureSurface:(NSString *)surfaceID revision:(NSString *)revision
{
  RN3Surface *surface = _transport.surfaces[surfaceID];
  RCTRootView *view = surface.view;
  if (!surface.layoutReady || ![surface.revision isEqual:revision] || !view.window) return nil;
  [view layoutSubtreeIfNeeded];
  [view displayIfNeeded];
  NSBitmapImageRep *bitmap = [view bitmapImageRepForCachingDisplayInRect:view.bounds];
  if (bitmap) [view cacheDisplayInRect:view.bounds toBitmapImageRep:bitmap];
  return bitmap;
}

- (BOOL)clickSurface:(NSString *)surfaceID atPoint:(NSPoint)point
{
  RCTRootView *view = _transport.surfaces[surfaceID].view;
  NSWindow *window = view.window;
  if (!window || !NSPointInRect(point, view.bounds)) return NO;
  if (!view.isFlipped) point.y = NSHeight(view.bounds) - point.y;
  [window makeKeyAndOrderFront:nil];
  NSPoint location = [view convertPoint:point toView:nil];
  NSTimeInterval time = NSProcessInfo.processInfo.systemUptime;
  // React Native for macOS pairs a mouse-up with its mouse-down by event number.
  NSInteger eventNumber = ++_clickEventNumber;
  NSEvent *down = [NSEvent mouseEventWithType:NSEventTypeLeftMouseDown location:location modifierFlags:0
      timestamp:time windowNumber:window.windowNumber context:nil eventNumber:eventNumber clickCount:1 pressure:1];
  NSEvent *up = [NSEvent mouseEventWithType:NSEventTypeLeftMouseUp location:location modifierFlags:0
      timestamp:time + 0.01 windowNumber:window.windowNumber context:nil eventNumber:eventNumber clickCount:1 pressure:0];
  [window postEvent:down atStart:NO];
  [window postEvent:up atStart:NO];
  return YES;
}

- (void)invalidateDocument:(NSString *)identifier onSurface:(NSString *)surfaceID
{
  RN3Surface *surface = _transport.surfaces[surfaceID];
  if (!surface) return;
  NSMutableDictionary *controls = [surface.controls mutableCopy];
  NSMutableDictionary *invalidations = [controls[@"invalidations"] mutableCopy] ?: [NSMutableDictionary new];
  invalidations[identifier] = @([invalidations[identifier] integerValue] + 1);
  controls[@"invalidations"] = invalidations;
  surface.controls = controls;
  surface.sequence++;
  [_transport publish:surfaceID];
}
- (BOOL)resizeForVerification:(NSSize)size onSurface:(NSString *)surfaceID
{
  NSWindow *window = _transport.surfaces[surfaceID].view.window;
  if (!window) return NO;
  [window setContentSize:size];
  [window.contentView layoutSubtreeIfNeeded];
  return YES;
}
- (NSView *)findIdentifier:(NSString *)identifier inView:(NSView *)view
{
  if (view.isAccessibilityElement && [view.accessibilityIdentifier isEqual:identifier]) return view;
  for (NSView *child in view.subviews) {
    if (child.isHidden) continue;
    NSView *match = [self findIdentifier:identifier inView:child];
    if (match) return match;
  }
  return nil;
}
- (NSDictionary *)accessibilityForSurface:(NSString *)surfaceID identifier:(NSString *)identifier
{
  RCTRootView *root = _transport.surfaces[surfaceID].view;
  NSView *view = [self findIdentifier:identifier inView:root];
  if (!view) return nil;
  NSRect frame = view.accessibilityFrame;
  NSRect rootFrame = [root.window convertRectToScreen:[root convertRect:root.bounds toView:nil]];
  return @{@"role": view.accessibilityRole ?: @"", @"label": view.accessibilityLabel ?: @"",
      @"width": @(frame.size.width), @"height": @(frame.size.height),
      @"insideSurface": @(NSContainsRect(NSInsetRect(rootFrame, -1, -1), frame))};
}
- (BOOL)pressReturnOnSurface:(NSString *)surfaceID identifier:(NSString *)identifier
{
  NSView *view = [self findIdentifier:identifier inView:_transport.surfaces[surfaceID].view];
  NSWindow *window = view.window;
  if (!window || ![window makeFirstResponder:view]) return NO;
  for (NSNumber *eventType in @[@(NSEventTypeKeyDown), @(NSEventTypeKeyUp)]) {
    NSEvent *event = [NSEvent keyEventWithType:eventType.unsignedIntegerValue location:NSZeroPoint modifierFlags:0
        timestamp:NSProcessInfo.processInfo.systemUptime windowNumber:window.windowNumber context:nil
        characters:@"\r" charactersIgnoringModifiers:@"\r" isARepeat:NO keyCode:36];
    [window postEvent:event atStart:NO];
  }
  return YES;
}

- (NSView *)findLabel:(NSString *)label inView:(NSView *)view
{
  if (view.isAccessibilityElement && [view.accessibilityLabel isEqual:label]) return view;
  for (NSView *child in view.subviews) {
    if (child.isHidden || NSIsEmptyRect(child.bounds)) continue;
    NSView *match = [self findLabel:label inView:child];
    if (match) return match;
  }
  return nil;
}
- (BOOL)clickAccessibleOnSurface:(NSString *)surfaceID label:(NSString *)label
{
  NSView *root = _transport.surfaces[surfaceID].view;
  NSView *view = [self findLabel:label inView:root];
  if (!view) return NO;
  NSPoint center = [view convertPoint:NSMakePoint(NSMidX(view.bounds), NSMidY(view.bounds)) toView:root];
  if (!root.isFlipped) center.y = NSHeight(root.bounds) - center.y;
  return [self clickSurface:surfaceID atPoint:center];
}
- (BOOL)hasAccessibleOnSurface:(NSString *)surfaceID label:(NSString *)label
{
  return [self findLabel:label inView:_transport.surfaces[surfaceID].view] != nil;
}
- (BOOL)isAccessibleSelectedOnSurface:(NSString *)surfaceID label:(NSString *)label
{
  return [self findLabel:label inView:_transport.surfaces[surfaceID].view].isAccessibilitySelected;
}
- (NSDictionary *)pagerRotationOnSurface:(NSString *)surfaceID vertical:(BOOL)vertical
{
  return RN3PagerRotationInView(_transport.surfaces[surfaceID].view, vertical);
}
- (WKWebView *)webViewIn:(NSView *)view
{
  if ([view isKindOfClass:WKWebView.class]) return (WKWebView *)view;
  for (NSView *child in view.subviews) {
    WKWebView *match = [self webViewIn:child];
    if (match) return match;
  }
  return nil;
}
- (void)readWebTextOnSurface:(NSString *)surfaceID completion:(void (^)(NSString *))completion
{
  WKWebView *web = [self webViewIn:_transport.surfaces[surfaceID].view];
  if (!web) { completion(nil); return; }
  [web evaluateJavaScript:@"document.body.innerText" completionHandler:^(id result, NSError *error) {
    completion([result isKindOfClass:NSString.class] ? result : nil);
  }];
}
- (void)captureWebOnSurface:(NSString *)surfaceID revision:(NSString *)revision
                 completion:(void (^)(NSImage *))completion
{
  RN3Surface *surface = _transport.surfaces[surfaceID];
  WKWebView *web = [self webViewIn:surface.view];
  NSWindow *window = web.window;
  NSInteger sequence = surface.sequence;
  if (!window || !surface.layoutReady || ![surface.revision isEqual:revision]) {
    completion(nil);
    return;
  }
  [web takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image, NSError *error) {
    BOOL current = self->_transport.surfaces[surfaceID] == surface &&
        [surface.revision isEqual:revision] && surface.sequence == sequence && web.window == window;
    if (self.onEvent) self.onEvent(@{@"type": @"webSnapshot", @"surfaceId": surfaceID, @"revision": revision,
        @"width": @(NSWidth(web.bounds)), @"height": @(NSHeight(web.bounds)),
        @"error": error.localizedDescription ?: @"", @"hasImage": @(image != nil)});
    completion(current && !error ? image : nil);
  }];
}
- (void)collectWebViews:(NSMutableArray<WKWebView *> *)views inside:(NSView *)view
{
  if (view.isHidden || NSIsEmptyRect(view.bounds)) return;
  if ([view isKindOfClass:WKWebView.class]) {
    [views addObject:(WKWebView *)view];
    return;
  }
  for (NSView *child in view.subviews) [self collectWebViews:views inside:child];
}
- (void)captureCompositeOnSurface:(NSString *)surfaceID revision:(NSString *)revision
                        completion:(void (^)(NSBitmapImageRep *))completion
{
  NSBitmapImageRep *base = [self captureSurface:surfaceID revision:revision];
  RN3Surface *surface = _transport.surfaces[surfaceID];
  NSView *root = surface.view;
  NSWindow *window = root.window;
  NSInteger sequence = surface.sequence;
  if (!base || !window) { completion(nil); return; }

  NSMutableArray<WKWebView *> *webViews = [NSMutableArray new];
  [self collectWebViews:webViews inside:root];
  if (!webViews.count) { completion(base); return; }

  NSRect bounds = root.bounds;
  NSRect frame = root.frame;
  NSSize size = base.size;
  NSRect viewport = NSMakeRect(0, 0, size.width, size.height);
  NSMutableArray<NSValue *> *rects = [NSMutableArray new];
  NSMutableDictionary<NSNumber *, NSImage *> *images = [NSMutableDictionary new];
  dispatch_group_t pending = dispatch_group_create();
  for (WKWebView *web in webViews) {
    NSRect region = [root convertRect:web.bounds fromView:web];
    CGFloat y = root.isFlipped ? NSMaxY(bounds) - NSMaxY(region) : NSMinY(region) - NSMinY(bounds);
    CGFloat sx = size.width / NSWidth(bounds), sy = size.height / NSHeight(bounds);
    NSRect destination = NSMakeRect((NSMinX(region) - NSMinX(bounds)) * sx, y * sy,
                                    NSWidth(region) * sx, NSHeight(region) * sy);
    NSUInteger index = rects.count;
    [rects addObject:[NSValue valueWithRect:destination]];
    dispatch_group_enter(pending);
    [web takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image, NSError *error) {
      if (image && !error && web.window == window) images[@(index)] = image;
      dispatch_group_leave(pending);
    }];
  }
  dispatch_group_notify(pending, dispatch_get_main_queue(), ^{
    if (self->_transport.surfaces[surfaceID] != surface || ![surface.revision isEqual:revision] ||
        surface.sequence != sequence || root.window != window || !NSEqualRects(root.bounds, bounds) || !NSEqualRects(root.frame, frame) ||
        images.count != rects.count) {
      completion(nil);
      return;
    }
    NSImage *composite = [NSImage imageWithSize:size flipped:NO drawingHandler:^BOOL(NSRect rect) {
      [base drawInRect:viewport];
      [rects enumerateObjectsUsingBlock:^(NSValue *value, NSUInteger index, BOOL *stop) {
        [images[@(index)] drawInRect:value.rectValue fromRect:NSZeroRect operation:NSCompositingOperationSourceOver
                            fraction:1 respectFlipped:YES hints:nil];
      }];
      return YES;
    }];
    NSData *data = composite.TIFFRepresentation;
    completion(data ? [NSBitmapImageRep imageRepWithData:data] : nil);
  });
}

- (void)dealloc { [_bridge invalidate]; }
@end
