#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface FixtureRuntime : NSObject
@property (nonatomic, copy, nullable) void (^onEvent)(NSDictionary<NSString *, id> *event);
- (instancetype)initWithBundleURL:(NSURL *)bundleURL;
- (NSView *)makeSurfaceWithID:(NSString *)surfaceID
    NS_SWIFT_NAME(makeSurface(id:));
- (void)showRevision:(NSString *)revision onSurface:(NSString *)surfaceID
    NS_SWIFT_NAME(show(revision:on:));
- (nullable NSBitmapImageRep *)captureSurface:(NSString *)surfaceID revision:(NSString *)revision
    NS_SWIFT_NAME(capture(surface:revision:));
- (BOOL)clickSurface:(NSString *)surfaceID atPoint:(NSPoint)point
    NS_SWIFT_NAME(click(surface:at:));
- (void)invalidateDocument:(NSString *)identifier onSurface:(NSString *)surfaceID
    NS_SWIFT_NAME(invalidate(document:on:));
- (BOOL)resizeForVerification:(NSSize)size onSurface:(NSString *)surfaceID
    NS_SWIFT_NAME(resize(_:on:));
- (nullable NSDictionary<NSString *, id> *)accessibilityForSurface:(NSString *)surfaceID identifier:(NSString *)identifier
    NS_SWIFT_NAME(accessibility(surface:identifier:));
- (BOOL)pressReturnOnSurface:(NSString *)surfaceID identifier:(NSString *)identifier
    NS_SWIFT_NAME(pressReturn(surface:identifier:));
- (BOOL)clickAccessibleOnSurface:(NSString *)surfaceID label:(NSString *)label
    NS_SWIFT_NAME(clickAccessible(surface:label:));
- (BOOL)hasAccessibleOnSurface:(NSString *)surfaceID label:(NSString *)label
    NS_SWIFT_NAME(hasAccessible(surface:label:));
- (BOOL)isAccessibleSelectedOnSurface:(NSString *)surfaceID label:(NSString *)label
    NS_SWIFT_NAME(isAccessibleSelected(surface:label:));
- (nullable NSDictionary<NSString *, NSNumber *> *)pagerRotationOnSurface:(NSString *)surfaceID vertical:(BOOL)vertical
    NS_SWIFT_NAME(pagerRotation(surface:vertical:));
- (void)readWebTextOnSurface:(NSString *)surfaceID completion:(void (^)(NSString * _Nullable))completion
    NS_SWIFT_NAME(readWebText(surface:completion:));
- (void)captureWebOnSurface:(NSString *)surfaceID revision:(NSString *)revision
                 completion:(void (^)(NSImage * _Nullable))completion
    NS_SWIFT_NAME(captureWeb(surface:revision:completion:));
- (void)captureCompositeOnSurface:(NSString *)surfaceID revision:(NSString *)revision
                        completion:(void (^)(NSBitmapImageRep * _Nullable))completion
    NS_SWIFT_NAME(captureComposite(surface:revision:completion:));
@end

NS_ASSUME_NONNULL_END
