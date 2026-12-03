#import <UIKit/UIKit.h>
#import <CoreVideo/CoreVideo.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^APPreviewDocumentReply)(NSDictionary * _Nullable document);
typedef void (^APPreviewDocumentResolver)(NSDictionary *request, APPreviewDocumentReply reply);
typedef void (^APPreviewEventHandler)(NSDictionary *event);
typedef UIImage * _Nullable (^APPreviewMediaFrame)(void);
typedef UIViewController * _Nullable (^APPreviewCustomViewProvider)(NSString *name);

/// Converts a camera sample's image buffer to a snapshot frame. Orient it to match the preview layer.
FOUNDATION_EXPORT UIImage * _Nullable APPreviewImageFromPixelBuffer(CVPixelBufferRef pixelBuffer);

@interface APPreviewSurface : UIView
- (instancetype)initWithSurfaceID:(NSString *)surfaceID contentView:(UIView *)contentView
                         resolver:(APPreviewDocumentResolver)resolver event:(APPreviewEventHandler)event
    NS_SWIFT_NAME(init(surfaceID:contentView:resolver:event:));
@property (nonatomic, copy, nullable) APPreviewCustomViewProvider customViewProvider;
- (void)setSnapshot:(nullable NSDictionary *)snapshot;
/// Revision-local controls. Return NO if the surface, revision, or interaction mode is inactive.
- (BOOL)setSelectedPath:(nullable NSString *)path revision:(NSString *)revision
    NS_SWIFT_NAME(setSelectedPath(_:revision:));
- (BOOL)invalidateDocument:(NSString *)identifier revision:(NSString *)revision
    NS_SWIFT_NAME(invalidateDocument(_:revision:));
- (BOOL)replayMotionForRevision:(NSString *)revision NS_SWIFT_NAME(replayMotion(revision:));
/// Registers a dedicated media layer and a current-frame provider for the active revision.
- (BOOL)registerMediaLayer:(CALayer *)layer revision:(NSString *)revision
                    frame:(APPreviewMediaFrame)frame NS_SWIFT_NAME(registerMediaLayer(_:revision:frame:));
/// Main-thread capture of the visible view subtree after frameReady for this revision.
- (nullable UIImage *)captureRevision:(NSString *)revision NS_SWIFT_NAME(capture(revision:));
- (void)close;
@end

NS_ASSUME_NONNULL_END
