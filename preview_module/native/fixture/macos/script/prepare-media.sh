#!/bin/bash
set -euo pipefail

shell=$1
media=$(mktemp -d)
trap 'rm -r "$media"' EXIT
xcrun swift "$shell/native/fixture/ios/MakeMedia.swift" "$media"
mkdir -p build/media
cp "$media"/*.mp4 build/media/
cp "$media/left_r1.mp4" build/media/appstent-rn7-snapshot-probe.mp4
icons=node_modules/@react-native-vector-icons/material-icons
cp "$icons/fonts/MaterialIcons.ttf" "$icons/glyphmaps/MaterialIcons.json" build/media/

# SVG 15.12.1's legacy image callback uses UIKit types in macOS builds.
ruby -e '
  path = "node_modules/react-native-svg/apple/Elements/RNSVGImage.mm"
  source = File.read(path)
  exit if source.include?("callback:^(__unused NSError *error, RCTPlatformImage *image)")

  before = "callback:^(__unused NSError *error, UIImage *image) {\n" +
           "                       dispatch_async(dispatch_get_main_queue(), ^{\n" +
           "                         self->_image = CGImageRetain(image.CGImage);"
  after = "callback:^(__unused NSError *error, RCTPlatformImage *image) {\n" +
          "                       dispatch_async(dispatch_get_main_queue(), ^{\n" +
          "#if TARGET_OS_OSX\n" +
          "                         CGImageRef bitmap = [image CGImageForProposedRect:NULL context:nil hints:nil];\n" +
          "#else\n" +
          "                         CGImageRef bitmap = image.CGImage;\n" +
          "#endif\n" +
          "                         if (!bitmap || self->_src != src) return;\n" +
          "                         CGImageRelease(self->_image);\n" +
          "                         self->_image = CGImageRetain(bitmap);"
  abort "Expected legacy SVG image loader in version 15.12.1" unless source.sub!(before, after)
  File.write(path, source)
'

# WebView 13.13.5 creates the child on attachment before React sets its frame.
ruby -e '
  path = "node_modules/react-native-webview/apple/RNCWebViewImpl.m"
  source = File.read(path)
  next_frame = "_webView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;"
  exit if source.include?(next_frame)
  initial = "_webView = [[RNCWKWebView alloc] initWithFrame:self.bounds configuration: wkWebViewConfig];"
  abort "Expected legacy WebKit view creation in 13.13.5" unless source.sub!(initial,
    initial + "\n#if TARGET_OS_OSX\n    " + next_frame + "\n#endif")
  before = "- (void)layoutSubviews\n{\n  [super layoutSubviews];"
  after = "#if TARGET_OS_OSX\n- (void)layout\n{\n  [super layout];\n#else\n" + before + "\n#endif"
  abort "Expected legacy WebKit layout in 13.13.5" unless source.sub!(before, after)
  File.write(path, source)
'
