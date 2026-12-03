#import <React/RCTImageURLLoader.h>
#import <UIKit/UIKit.h>

@interface APPreviewImageLoader : NSObject <RCTImageURLLoader>
@end

@implementation APPreviewImageLoader
RCT_EXPORT_MODULE()
+ (BOOL)requiresMainQueueSetup { return NO; }
- (BOOL)canLoadImageURL:(NSURL *)url { return [url.scheme isEqualToString:@"appstent-preview-image"]; }

- (RCTImageLoaderCancellationBlock)loadImageForURL:(NSURL *)url size:(CGSize)size scale:(CGFloat)scale
                                       resizeMode:(RCTResizeMode)resizeMode
                                  progressHandler:(RCTImageLoaderProgressBlock)progress
                               partialLoadHandler:(RCTImageLoaderPartialLoadBlock)partial
                                completionHandler:(RCTImageLoaderCompletionBlock)completion {
  NSURLComponents *parts = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
  NSString *name;
  NSURLQueryItem *item = parts.queryItems.firstObject;
  if (parts.queryItems.count == 1 && [item.name isEqualToString:@"name"]) name = item.value;
  UIImage *image;
  NSArray<NSString *> *components = [name componentsSeparatedByString:@"/"];
  if (name.length && name.length <= 256 && ![name containsString:@"\\"] &&
      ![components containsObject:@""] && ![components containsObject:@"."] && ![components containsObject:@".."]) {
    if ([parts.host isEqualToString:@"local"]) {
      image = [UIImage imageNamed:name inBundle:NSBundle.mainBundle compatibleWithTraitCollection:nil];
    } else if ([parts.host isEqualToString:@"system"] && components.count == 1) {
      UIImageSymbolConfiguration *config = [UIImageSymbolConfiguration configurationWithPointSize:96
                                                                                         weight:UIImageSymbolWeightRegular];
      UIImage *symbol = [UIImage systemImageNamed:name withConfiguration:config];
      if (symbol.size.width > 0 && symbol.size.height > 0) {
        UIGraphicsImageRenderer *raster = [[UIGraphicsImageRenderer alloc] initWithSize:symbol.size];
        image = [raster imageWithActions:^(UIGraphicsImageRendererContext *context) {
          [[symbol imageWithTintColor:UIColor.blackColor renderingMode:UIImageRenderingModeAlwaysOriginal]
              drawAtPoint:CGPointZero];
        }];
      }
    }
  }
  completion(image ? nil : [NSError errorWithDomain:@"AppstentPreviewImage" code:1
                                            userInfo:@{NSLocalizedDescriptionKey: @"Preview image unavailable."}], image);
  return nil;
}
@end
