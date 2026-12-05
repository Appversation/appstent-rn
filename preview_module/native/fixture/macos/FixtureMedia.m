#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <CoreText/CoreText.h>
#import <React/RCTConvert.h>
#import <React/RCTImageURLLoader.h>
#import <React/RCTView.h>
#import <React/RCTViewManager.h>

@interface RN3SymbolLoader : NSObject <RCTImageURLLoader>
@end

static NSImage *RN3MaterialIcon(NSString *name)
{
  static NSDictionary *glyphs;
  static NSFont *font;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSBundle *bundle = [NSBundle bundleForClass:RN3SymbolLoader.class];
    NSURL *fontURL = [bundle URLForResource:@"MaterialIcons" withExtension:@"ttf"];
    if (fontURL) {
      CTFontManagerRegisterFontsForURL((__bridge CFURLRef)fontURL, kCTFontManagerScopeProcess, NULL);
      font = [NSFont fontWithName:@"MaterialIcons-Regular" size:96];
    }
    NSURL *map = [bundle URLForResource:@"MaterialIcons" withExtension:@"json"];
    NSData *data = map ? [NSData dataWithContentsOfURL:map] : nil;
    if (data) glyphs = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
  });
  NSString *key = [name.lowercaseString stringByReplacingOccurrencesOfString:@"_" withString:@"-"];
  NSNumber *scalar = glyphs[key];
  if (!font || !scalar || scalar.unsignedIntValue > UINT16_MAX) return nil;
  unichar code = scalar.unsignedShortValue;
  NSString *text = [NSString stringWithCharacters:&code length:1];
  NSDictionary *attributes = @{NSFontAttributeName:font, NSForegroundColorAttributeName:NSColor.blackColor};
  return [NSImage imageWithSize:NSMakeSize(104, 104) flipped:NO drawingHandler:^BOOL(NSRect rect) {
    NSSize size = [text sizeWithAttributes:attributes];
    [text drawAtPoint:NSMakePoint(NSMidX(rect) - size.width / 2, NSMidY(rect) - size.height / 2)
       withAttributes:attributes];
    return YES;
  }];
}

@implementation RN3SymbolLoader
RCT_EXPORT_MODULE()
+ (BOOL)requiresMainQueueSetup { return NO; }
- (BOOL)requiresScheduling { return NO; }
- (BOOL)canLoadImageURL:(NSURL *)url { return [url.scheme isEqualToString:@"appstent-symbol"]; }

- (RCTImageLoaderCancellationBlock)loadImageForURL:(NSURL *)url size:(CGSize)size scale:(CGFloat)scale
                                       resizeMode:(RCTResizeMode)resizeMode
                                  progressHandler:(RCTImageLoaderProgressBlock)progress
                               partialLoadHandler:(RCTImageLoaderPartialLoadBlock)partial
                                completionHandler:(RCTImageLoaderCompletionBlock)completion
{
  NSString *name = url.lastPathComponent;
  NSImage *image = [NSImage imageWithSystemSymbolName:name accessibilityDescription:nil];
  if (image) {
    // Resolve the system glyph to a bitmap so RN's raster image pipeline can tint it.
    NSImageSymbolConfiguration *config = [NSImageSymbolConfiguration configurationWithPointSize:96
                                                                                          weight:NSFontWeightRegular];
    image = [image imageWithSymbolConfiguration:config];
  } else {
    image = RN3MaterialIcon(name);
  }
  if (image) {
    CGImageRef glyph = [image CGImageForProposedRect:NULL context:nil hints:nil];
    if (glyph) image = [[NSImage alloc] initWithCGImage:glyph size:image.size];
  }
  NSError *error = image ? nil : [NSError errorWithDomain:@"RN3Symbol" code:1 userInfo:nil];
  completion(error, image);
  return nil;
}
@end

@interface RN3GradientView : RCTView
@property (nonatomic, copy) NSArray<NSNumber *> *colors;
@property (nonatomic) CGPoint start;
@property (nonatomic) CGPoint end;
@end

@implementation RN3GradientView {
  CAGradientLayer *_gradient;
}
- (instancetype)initWithFrame:(NSRect)frame
{
  if ((self = [super initWithFrame:frame])) {
    self.wantsLayer = YES;
    _gradient = [CAGradientLayer layer];
    [self.layer insertSublayer:_gradient atIndex:0];
  }
  return self;
}
- (void)setColors:(NSArray<NSNumber *> *)colors
{
  _colors = [colors copy];
  NSMutableArray *values = [NSMutableArray arrayWithCapacity:colors.count];
  for (NSNumber *color in colors) {
    CGColorRef value = [RCTConvert NSColor:color].CGColor;
    if (value) [values addObject:(__bridge id)value];
  }
  _gradient.colors = values;
}
- (void)setStart:(CGPoint)start { _start = start; _gradient.startPoint = CGPointMake(start.x, 1 - start.y); }
- (void)setEnd:(CGPoint)end { _end = end; _gradient.endPoint = CGPointMake(end.x, 1 - end.y); }
- (void)layout
{
  [super layout];
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _gradient.frame = self.bounds;
  [CATransaction commit];
}
@end

@interface RN3LinearGradientManager : RCTViewManager
@end
@implementation RN3LinearGradientManager
RCT_EXPORT_MODULE(RN3LinearGradient)
RCT_EXPORT_VIEW_PROPERTY(colors, NSArray)
RCT_EXPORT_VIEW_PROPERTY(start, CGPoint)
RCT_EXPORT_VIEW_PROPERTY(end, CGPoint)
- (NSView *)view { return [[RN3GradientView alloc] initWithFrame:NSZeroRect]; }
@end

@interface RN3VideoFrame : NSView
@property (nonatomic, strong) NSImage *image;
@property (nonatomic) BOOL cover;
@end

@implementation RN3VideoFrame
- (void)drawRect:(NSRect)dirtyRect
{
  if (!self.image) return;
  NSRect bounds = self.bounds;
  CGFloat sx = NSWidth(bounds) / self.image.size.width, sy = NSHeight(bounds) / self.image.size.height;
  CGFloat scale = self.cover ? MAX(sx, sy) : MIN(sx, sy);
  NSSize size = NSMakeSize(self.image.size.width * scale, self.image.size.height * scale);
  NSRect destination = NSMakeRect(NSMidX(bounds) - size.width / 2, NSMidY(bounds) - size.height / 2,
                                  size.width, size.height);
  [NSGraphicsContext saveGraphicsState];
  NSRectClip(bounds);
  [self.image drawInRect:destination fromRect:NSZeroRect operation:NSCompositingOperationSourceOver
                  fraction:1 respectFlipped:YES hints:nil];
  [NSGraphicsContext restoreGraphicsState];
}
- (NSView *)hitTest:(NSPoint)point { return nil; }
@end

@interface RN3VideoView : RCTView
@property (nonatomic, copy) NSString *uri;
@property (nonatomic, copy) NSString *resizeMode;
@property (nonatomic) BOOL repeat;
@property (nonatomic) BOOL paused;
@property (nonatomic) BOOL muted;
@property (nonatomic) BOOL controls;
@end

@implementation RN3VideoView {
  AVPlayer *_player;
  AVPlayerItemVideoOutput *_output;
  NSTimer *_timer;
  RN3VideoFrame *_frame;
  NSButton *_toggle;
}

- (instancetype)initWithFrame:(NSRect)frame
{
  if ((self = [super initWithFrame:frame])) {
    _frame = [[RN3VideoFrame alloc] initWithFrame:self.bounds];
    [self addSubview:_frame];
  }
  return self;
}

- (void)setUri:(NSString *)uri
{
  if ([_uri isEqualToString:uri]) return;
  _uri = [uri copy];
  if (_player.currentItem) {
    [NSNotificationCenter.defaultCenter removeObserver:self name:AVPlayerItemDidPlayToEndTimeNotification
                                               object:_player.currentItem];
  }
  [_player pause];
  _player = nil;
  _output = nil;
  _frame.image = nil;
  _frame.needsDisplay = YES;
  NSURL *url = [NSURL URLWithString:uri];
  if (!url.scheme && [uri isEqualToString:uri.lastPathComponent]) {
    NSString *name = uri.stringByDeletingPathExtension;
    NSArray *extensions = uri.pathExtension.length ? @[uri.pathExtension] : @[@"mp4", @"mov", @"m4v"];
    url = nil;
    for (NSString *extension in extensions) {
      url = [NSBundle.mainBundle URLForResource:name withExtension:extension];
      if (url) break;
    }
    if (!url && [name isEqualToString:@"appstent-rn7-snapshot-probe"] &&
        (!uri.pathExtension.length || [uri.pathExtension isEqualToString:@"mp4"])) {
      url = [[NSBundle bundleForClass:self.class] URLForResource:name withExtension:@"mp4"];
    }
  } else if (![@[@"https", @"http"] containsObject:url.scheme ?: @""]) {
    url = nil;
  }
  if (!url) return;
  AVPlayerItem *item = [AVPlayerItem playerItemWithURL:url];
  _output = [[AVPlayerItemVideoOutput alloc] initWithPixelBufferAttributes:
      @{(id)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)}];
  [item addOutput:_output];
  _player = [AVPlayer playerWithPlayerItem:item];
  _player.muted = self.muted;
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(reachedEnd:)
      name:AVPlayerItemDidPlayToEndTimeNotification object:item];
  [self updatePlayback];
}

- (void)setMuted:(BOOL)muted { _muted = muted; _player.muted = muted; }
- (void)setPaused:(BOOL)paused { _paused = paused; [self updatePlayback]; }
- (void)setResizeMode:(NSString *)mode
{
  _resizeMode = [mode copy];
  _frame.cover = [mode isEqualToString:@"cover"];
  _frame.needsDisplay = YES;
}
- (void)setControls:(BOOL)controls
{
  _controls = controls;
  if (controls && !_toggle) {
    _toggle = [NSButton buttonWithTitle:@"Play" target:self action:@selector(toggle:)];
    [self addSubview:_toggle];
  }
  _toggle.hidden = !controls;
  self.needsLayout = YES;
}
- (void)toggle:(id)sender { self.paused = !self.paused; }
- (void)updatePlayback
{
  if (self.window && !self.paused) [_player play];
  else [_player pause];
  _toggle.title = self.paused ? @"Play" : @"Pause";
}
- (void)reachedEnd:(NSNotification *)note
{
  if (!self.repeat) { self.paused = YES; return; }
  [_player seekToTime:kCMTimeZero completionHandler:^(BOOL finished) {
    dispatch_async(dispatch_get_main_queue(), ^{ if (finished) [self updatePlayback]; });
  }];
}
- (void)viewDidMoveToWindow
{
  [super viewDidMoveToWindow];
  [_timer invalidate];
  _timer = nil;
  if (self.window) {
    __weak RN3VideoView *weakSelf = self;
    _timer = [NSTimer timerWithTimeInterval:1.0 / 30 repeats:YES block:^(NSTimer *timer) {
      [weakSelf readFrame];
    }];
    [NSRunLoop.mainRunLoop addTimer:_timer forMode:NSRunLoopCommonModes];
  }
  [self updatePlayback];
}
- (void)readFrame
{
  if (!_output) return;
  CMTime time = [_output itemTimeForHostTime:CACurrentMediaTime()];
  if (!CMTIME_IS_NUMERIC(time) || ![_output hasNewPixelBufferForItemTime:time]) return;
  CVPixelBufferRef buffer = [_output copyPixelBufferForItemTime:time itemTimeForDisplay:NULL];
  if (!buffer) return;
  static CIContext *context;
  static dispatch_once_t once;
  dispatch_once(&once, ^{ context = [CIContext context]; });
  CIImage *source = [CIImage imageWithCVPixelBuffer:buffer];
  CGImageRef image = [context createCGImage:source fromRect:source.extent];
  CVPixelBufferRelease(buffer);
  if (!image) return;
  _frame.image = [[NSImage alloc] initWithCGImage:image size:source.extent.size];
  CGImageRelease(image);
  _frame.needsDisplay = YES;
}
- (void)layout
{
  [super layout];
  _frame.frame = self.bounds;
  _toggle.frame = NSMakeRect(4, NSHeight(self.bounds) - 28, 70, 24);
}
- (void)dealloc { [_timer invalidate]; [NSNotificationCenter.defaultCenter removeObserver:self]; }
@end

@interface RN3VideoManager : RCTViewManager
@end
@implementation RN3VideoManager
RCT_EXPORT_MODULE(RN3Video)
RCT_EXPORT_VIEW_PROPERTY(uri, NSString)
RCT_EXPORT_VIEW_PROPERTY(resizeMode, NSString)
RCT_EXPORT_VIEW_PROPERTY(repeat, BOOL)
RCT_EXPORT_VIEW_PROPERTY(paused, BOOL)
RCT_EXPORT_VIEW_PROPERTY(muted, BOOL)
RCT_EXPORT_VIEW_PROPERTY(controls, BOOL)
- (NSView *)view { return [[RN3VideoView alloc] initWithFrame:NSZeroRect]; }
@end
